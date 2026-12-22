#!/usr/bin/env python3
"""运行期间 TCP 连接持续增长检查（通用运行检查，测试工具，不是 Agent 生成程序，不进图谱）。

检查对象：本次运行启动并记录 PID 的生成程序。只读采样（lsof），统计每个程序仍持有的 TCP 连接，按
「程序 + 方向 + 端点」分组形成采样序列，再按规则判断是否持续增长。只针对 TCP，不代表其他通信方式。
- 持有中：进程仍持有文件描述符的连接套接字（ESTABLISHED、CLOSE_WAIT、SYN_SENT 等）。LISTEN 单列为监听，不计入连接；
  TIME_WAIT、CLOSED 视为已关闭，不计入（程序释放后的连接一般不再归属进程）。
- 方向：本地端口属于该程序同一采样时刻的监听端口为入站（按本地监听地址分组），否则为出站（按远端地址分组）。
- 端点标注：与任务端点参数（源端、目标端部署配置的 host:port）一致的分组标注 source 或 target。
- 分组判定：采样序列前后各取三分之一；末段中位数比首段中位数至少多 min_increase，且末段最小值高于首段最小值（下限抬升），
  判为持续增长，否则稳定。稳定的多个连接、正常关闭后重连不判错。
- 结论：任一分组持续增长为 failed；有效采样不足、采样失败比例超限、被检查程序在观察期间退出为 incomplete（不算通过）；
  其余为 passed。完整采样序列、参数与每组判断理由都写入结果。
- 修改对象：出站连接持续增长的程序即发起者；只有入站增长时，若监控范围内有对应出站增长的程序则归该程序，
  若入站连接以 CLOSE_WAIT 为主则归接受连接却未释放的程序，否则无法确定。
不含任何端口、协议名称、日志文本或生成代码名称的特判。
"""
from __future__ import annotations

import ipaddress
import math
import os
import statistics
import subprocess
import time

CHECK_ID = "tcp_connection_growth"
CHECK_VERSION = "1"
ENABLED_ON = "2026-09-17"
REQUIREMENT = ("被检查程序运行期间持有的 TCP 连接数不得随执行周期持续增长"
               "（稳定的多个连接、正常关闭后重连不算增长；已关闭的 TIME_WAIT 与监听套接字不计入）")
DEFAULT_PARAMS = {"observe_cycles": 30, "samples_per_cycle": 1, "warmup_cycles": 3, "min_increase": 3,
                  "min_valid_fraction": 0.9}
NOT_HELD_STATES = {"LISTEN", "TIME_WAIT", "CLOSED"}
LSOF = "lsof"


# ── 任务参数 ─────────────────────────────────────────────────────────────
def _value(v):
    return v.get("value") if isinstance(v, dict) and "value" in v else v


def task_cycle_seconds(ctx):
    """执行周期取自任务参数（execution_cycle_ms 优先，其次 poll_interval_ms），缺失时取两侧部署配置的轮询或订阅间隔。
    返回 (秒, 来源说明)；都没有时返回 (None, 原因)。"""
    params = ((ctx.get("task") or {}).get("requirements") or {}).get("parameters") or {}
    for key in ("execution_cycle_ms", "poll_interval_ms"):
        v = _value(params.get(key))
        if isinstance(v, (int, float)) and not isinstance(v, bool) and v > 0:
            return v / 1000.0, f"任务参数 {key}={v}"
    for side in ("source", "target"):
        pr = (ctx.get(side) or {}).get("profile") or {}
        for key in ("poll_interval_ms", "subscription_interval_ms"):
            v = pr.get(key)
            if isinstance(v, (int, float)) and not isinstance(v, bool) and v > 0:
                return v / 1000.0, f"{side} 部署配置 {key}={v}"
    return None, "任务参数与部署配置都没有执行周期"


def task_endpoints(ctx):
    """任务端点参数：两侧部署配置的 host:port（有 broker_host/broker_port 时一并列出）。"""
    out = {}
    for side in ("source", "target"):
        pr = (ctx.get(side) or {}).get("profile") or {}
        for hk, pk, label in (("host", "port", side), ("broker_host", "broker_port", f"{side}_broker")):
            if pr.get(hk) is not None and pr.get(pk) is not None:
                out[label] = [str(pr[hk]), int(pr[pk])]
    return out


# ── 采样 ─────────────────────────────────────────────────────────────────
def split_hostport(text):
    text = text.strip()
    if text.startswith("["):
        host, _, rest = text[1:].partition("]")
        return host, int(rest.lstrip(":")) if rest.lstrip(":").isdigit() else None
    host, _, port = text.rpartition(":")
    return host, int(port) if port.isdigit() else None


def parse_lsof_fields(text):
    """解析 lsof -F pfnT 输出：{pid: [{"fd", "local", "remote", "state"}]}。"""
    out, pid, cur = {}, None, None
    for ln in text.splitlines():
        if not ln:
            continue
        tag, val = ln[0], ln[1:]
        if tag == "p":
            pid = int(val)
            out.setdefault(pid, [])
            cur = None
        elif tag == "f" and pid is not None:
            cur = {"fd": val, "local": None, "remote": None, "state": None}
            out[pid].append(cur)
        elif tag == "n" and cur is not None:
            local, sep, remote = val.partition("->")
            cur["local"], cur["remote"] = local, (remote if sep else None)
        elif tag == "T" and cur is not None and val.startswith("ST="):
            cur["state"] = val[3:]
    return out


def lsof_sampler(lsof_cmd=LSOF, timeout=10):
    """返回 sampler(pids) -> (ok, sockets_by_pid, error)。lsof 对没有 TCP 套接字的进程返回 1 且无输出，
    所以存活由调用方另行判断；命令无法执行、超时或返回码大于 1 视为采样失败。"""
    def sample(pids):
        cmd = [lsof_cmd, "-nP", "-a", "-p", ",".join(str(p) for p in pids), "-iTCP", "-F", "pfnT"]
        try:
            r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        except (OSError, subprocess.TimeoutExpired) as e:
            return False, {}, f"{type(e).__name__}: {e}"
        if r.returncode not in (0, 1):
            return False, {}, f"returncode={r.returncode} stderr={r.stderr.strip()[:200]}"
        return True, parse_lsof_fields(r.stdout), None
    sample.description = f"{lsof_cmd} -nP -a -p <记录的 PID> -iTCP -F pfnT（只读）"
    return sample


def _same_host(a, b):
    try:
        return ipaddress.ip_address(a) == ipaddress.ip_address(b)
    except ValueError:
        return str(a).lower() == str(b).lower()


def endpoint_label(host, port, endpoints):
    for label, (h, p) in endpoints.items():
        if port == p and _same_host(host, h):
            return label
    return None


def group_sockets(sockets, endpoints):
    """单个程序单次采样的分组：{"listening": [...], "groups": {key: {...}}}。"""
    listen_ports = {split_hostport(s["local"])[1] for s in sockets if s.get("state") == "LISTEN" and s.get("local")}
    listening, groups = [], {}
    for s in sockets:
        state = s.get("state") or "UNKNOWN"
        if state == "LISTEN":
            listening.append(s.get("local"))
            continue
        if not s.get("local") or not s.get("remote"):
            continue
        lh, lp = split_hostport(s["local"])
        rh, rp = split_hostport(s["remote"])
        if lp in listen_ports:
            direction, host, port = "inbound", lh, lp
        else:
            direction, host, port = "outbound", rh, rp
        key = f"{direction}|{host}:{port}"
        g = groups.setdefault(key, {"direction": direction, "endpoint": f"{host}:{port}",
                                    "task_endpoint": endpoint_label(host, port, endpoints),
                                    "held": 0, "states": {}})
        g["states"][state] = g["states"].get(state, 0) + 1
        if state not in NOT_HELD_STATES:
            g["held"] += 1
    return {"listening": sorted(set(listening)), "groups": groups}


# ── 判定 ─────────────────────────────────────────────────────────────────
def judge_series(counts, min_increase):
    n = len(counts)
    k = n // 3
    if k < 2:
        return {"verdict": "insufficient", "reason": f"有效采样 {n} 个，不足以分段比较（每段至少 2 个）"}
    first, last = counts[:k], counts[-k:]
    fm, lm = statistics.median(first), statistics.median(last)
    fmin, lmin = min(first), min(last)
    increase = lm - fm
    floor_rise = lmin > fmin
    growing = increase >= min_increase and floor_rise
    return {"verdict": "growing" if growing else "stable", "segment_samples": k,
            "first_median": fm, "last_median": lm, "first_min": fmin, "last_min": lmin,
            "increase": increase, "floor_rise": floor_rise,
            "reason": (f"首段 {k} 个采样中位数 {fm}、最小 {fmin}；末段中位数 {lm}、最小 {lmin}；"
                       f"中位数增加 {increase}（阈值 {min_increase}），下限{'抬升' if floor_rise else '未抬升'}"
                       f" → {'持续增长' if growing else '稳定'}")}


def evaluate(samples, programs, params, endpoints):
    """samples：observe 产生的采样列表。programs：{程序名: PID}。"""
    expected = params["observe_cycles"] * params["samples_per_cycle"]
    min_valid = math.ceil(expected * params["min_valid_fraction"])
    res = {"programs": {}, "expected_samples": expected, "min_valid_samples": min_valid}
    ok_samples = [s for s in samples if s["ok"]]
    res["valid_samples"] = len(ok_samples)
    res["failed_samples"] = len(samples) - len(ok_samples)
    overall_incomplete = []
    for name, pid in programs.items():
        exited = [s["t"] for s in samples if not s["alive"].get(name, False)]
        valid = [s for s in ok_samples if s["alive"].get(name, False)]
        keys = sorted({k for s in valid for k in s["programs"][name]["groups"]})
        groups = {}
        for key in keys:
            first = next(s["programs"][name]["groups"][key] for s in valid if key in s["programs"][name]["groups"])
            series = [s["programs"][name]["groups"].get(key, {}).get("held", 0) for s in valid]
            j = judge_series(series, params["min_increase"])
            last = next((s["programs"][name]["groups"][key] for s in reversed(valid)
                         if key in s["programs"][name]["groups"]), first)
            groups[key] = {"direction": first["direction"], "endpoint": first["endpoint"],
                           "task_endpoint": first["task_endpoint"], "held_series": series,
                           "last_states": last["states"], **j}
        p = {"pid": pid, "valid_samples": len(valid), "exited_during_observation": bool(exited),
             "listening_last": valid[-1]["programs"][name]["listening"] if valid else None, "groups": groups}
        if exited:
            p["verdict"], p["reason"] = "incomplete", f"观察期间进程退出（首次发现于 {exited[0]:.1f} 秒）"
        elif len(valid) < min_valid:
            p["verdict"], p["reason"] = "incomplete", f"有效采样 {len(valid)} 个，少于要求的 {min_valid} 个"
        elif any(g["verdict"] == "growing" for g in groups.values()):
            p["verdict"] = "failed"
            p["reason"] = "；".join(f"{g['direction']} {g['endpoint']} 持续增长" for g in groups.values()
                                   if g["verdict"] == "growing")
        elif any(g["verdict"] == "insufficient" for g in groups.values()):
            p["verdict"], p["reason"] = "incomplete", "存在无法分段判断的分组"
        else:
            p["verdict"] = "passed"
            p["reason"] = "全部分组稳定" if groups else "观察期间没有持有中的 TCP 连接"
        res["programs"][name] = p
        if p["verdict"] == "incomplete":
            overall_incomplete.append(name)
    if any(p["verdict"] == "failed" for p in res["programs"].values()):
        res["verdict"] = "failed"
        res["reason"] = "；".join(f"{n}：{p['reason']}" for n, p in res["programs"].items() if p["verdict"] == "failed")
    elif overall_incomplete or len(ok_samples) < min_valid:
        res["verdict"] = "incomplete"
        res["reason"] = (f"有效采样 {len(ok_samples)}/{expected}（要求至少 {min_valid}）；"
                         + "；".join(f"{n}：{res['programs'][n]['reason']}" for n in overall_incomplete))
    else:
        res["verdict"] = "passed"
        res["reason"] = "全部被检查程序的连接分组稳定"
    res["incomplete_programs"] = overall_incomplete
    res["owner"] = decide_owner(res)
    return res


def decide_owner(res):
    growing = [(name, g) for name, p in res["programs"].items() for g in p["groups"].values()
               if g["verdict"] == "growing"]
    if not growing:
        return {"owner": None, "reason": "没有持续增长的分组"}
    outbound = [(n, g) for n, g in growing if g["direction"] == "outbound"]
    if outbound:
        top = max(g["increase"] for _, g in outbound)
        leaders = sorted({n for n, g in outbound if g["increase"] == top})
        if len(leaders) > 1:
            return {"owner": None, "reason": f"多个程序的出站连接同等增长（{leaders}），无法确定修改对象"}
        n, g = next((n, g) for n, g in outbound if g["increase"] == top)
        mirrored = sorted({f"{m} 入站 {h['endpoint']}" for m, h in growing
                           if h["direction"] == "inbound" and h["endpoint"] == g["endpoint"]})
        return {"owner": n, "group": f"outbound|{g['endpoint']}",
                "reason": f"{n} 主动建立到 {g['endpoint']} 的连接在观察期内持续增长"
                          + (f"；对应的入站增长：{mirrored}" if mirrored else "")}
    for n, g in growing:
        states = g.get("last_states") or {}
        held = sum(v for k, v in states.items() if k not in NOT_HELD_STATES)
        if held and states.get("CLOSE_WAIT", 0) * 2 > held:
            return {"owner": n, "group": f"inbound|{g['endpoint']}",
                    "reason": f"{n} 接受的连接持续增长且以 CLOSE_WAIT 为主，对端已关闭而本程序未释放"}
    return {"owner": None, "reason": "只观察到入站连接增长，发起连接的程序不在检查范围内，无法确定修改对象"}


# ── 观察 ─────────────────────────────────────────────────────────────────
def observe(programs, endpoints, cycle_s, params, sampler=None, clock=time.monotonic, sleep=time.sleep):
    """programs：{程序名: {"pid": int, "alive": callable}}。先预热，再按固定间隔采样，最后判定。"""
    params = {**DEFAULT_PARAMS, **(params or {})}
    sampler = sampler or lsof_sampler()
    pids = {n: p["pid"] for n, p in programs.items()}
    result = {"check_id": CHECK_ID, "check_version": CHECK_VERSION, "enabled_on": ENABLED_ON,
              "requirement": REQUIREMENT, "scope": "TCP", "params": params, "cycle_s": cycle_s,
              "endpoints": endpoints, "sampler": getattr(sampler, "description", "custom"), "pids": pids,
              "samples": []}
    if not cycle_s or cycle_s <= 0 or not programs:
        result.update(verdict="incomplete", reason="缺少执行周期或被检查程序，未采样", owner={"owner": None})
        return result
    interval = cycle_s / params["samples_per_cycle"]
    result.update(interval_s=interval, warmup_s=params["warmup_cycles"] * cycle_s,
                  observe_s=params["observe_cycles"] * cycle_s)
    t0 = clock()
    sleep(result["warmup_s"])
    start = clock()
    total = params["observe_cycles"] * params["samples_per_cycle"]
    for i in range(total):
        due = start + i * interval
        wait = due - clock()
        if wait > 0:
            sleep(wait)
        t = clock() - t0
        alive = {n: bool(p["alive"]()) for n, p in programs.items()}
        try:
            ok, sockets, err = sampler(sorted(set(pids.values())))
        except Exception as e:  # noqa: BLE001  采样器异常同样记为失败采样
            ok, sockets, err = False, {}, f"{type(e).__name__}: {e}"
        rec = {"i": i, "t": round(t, 3), "ok": ok, "error": err, "alive": alive, "programs": {}}
        if ok:
            for n, pid in pids.items():
                rec["programs"][n] = group_sockets(sockets.get(pid, []), endpoints)
        result["samples"].append(rec)
    result["elapsed_s"] = round(clock() - t0, 3)
    result.update(evaluate(result["samples"], pids, params, endpoints))
    if result["failed_samples"]:
        errors = sorted({s["error"] for s in result["samples"] if not s["ok"]})
        result["sampling_errors"] = errors[:5]
        if result["verdict"] == "incomplete":
            result["reason"] = f"采样失败 {result['failed_samples']} 次：{errors[:3]}；{result['reason']}"
    return result


def summary(res):
    """进入运行记录与分析结果的摘要（完整采样另存文件）。"""
    return {"check_id": res.get("check_id"), "check_version": res.get("check_version"),
            "enabled_on": res.get("enabled_on"), "verdict": res.get("verdict"), "reason": res.get("reason"),
            "owner": res.get("owner"), "params": res.get("params"), "cycle_s": res.get("cycle_s"),
            "valid_samples": res.get("valid_samples"), "failed_samples": res.get("failed_samples"),
            "expected_samples": res.get("expected_samples"),
            "programs": {n: {"verdict": p["verdict"], "reason": p["reason"],
                             "groups": {k: {x: g[x] for x in ("direction", "endpoint", "task_endpoint", "verdict",
                                                              "reason", "held_series", "last_states")}
                                        for k, g in p["groups"].items()}}
                         for n, p in (res.get("programs") or {}).items()}}


def render_feedback(s, cycle_source=None):
    """把检查摘要排版为反馈提示词中的运行观测（只陈述采样事实、参数与判定依据）。"""
    p = s.get("params") or {}
    L = [f"- 运行检查 {s.get('check_id')}（版本 {s.get('check_version')}，{s.get('enabled_on')} 启用；与原有功能检查分开记录）："
         f"{'未通过' if s.get('verdict') == 'failed' else s.get('verdict')}",
         f"    检查要求：{REQUIREMENT}",
         f"    检查方式：只读采样本次启动并记录 PID 的程序所持有的 TCP 连接，按程序、方向与端点分组",
         f"    参数：执行周期 {s.get('cycle_s')} 秒" + (f"（{cycle_source}）" if cycle_source else "")
         + f"；预热 {p.get('warmup_cycles')} 个周期后观察 {p.get('observe_cycles')} 个周期，每周期采样 "
           f"{p.get('samples_per_cycle')} 次；有效采样 {s.get('valid_samples')}/{s.get('expected_samples')}",
         f"    判定规则：序列前后各取三分之一，末段中位数比首段至少多 {p.get('min_increase')} 且末段最小值高于首段最小值，"
         f"判为持续增长"]
    for name, prog in (s.get("programs") or {}).items():
        L.append(f"    程序 {name}：{prog['verdict']}（{prog['reason']}）")
        for g in prog["groups"].values():
            arrow = "出站 →" if g["direction"] == "outbound" else "入站 ←"
            tag = f"（{g['task_endpoint']} 端点）" if g.get("task_endpoint") else ""
            L.append(f"      {arrow} {g['endpoint']}{tag}：{g['verdict']}；各采样持有连接数 "
                     f"{','.join(str(x) for x in g['held_series'])}；{g['reason']}；末次采样状态 {g['last_states']}")
    own = s.get("owner") or {}
    L.append(f"    修改对象判断：{own.get('owner')}（{own.get('reason')}）")
    return L


def pid_alive(pid):
    try:
        os.kill(int(pid), 0)
        return True
    except OSError:
        return False
