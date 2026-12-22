#!/usr/bin/env python3
"""锌冶炼案例 U2S 固定 OPC UA 数据源（固定装置，测试工具，不由 Agent 生成，不进图谱）。

- 按案例配置的 simulation_config.<OPC UA 源配置键> 提供源节点：端点、命名空间 URI 取自需求文件；
- 节点取自案例配置指定的点位表：按 selector 选行，地址列给出 nsu 字符串标识，类型列给出成员类型；
  一维数组按点位表的 ArrayDimensions（或类型写法 Float[N]）建定长数组，多行共用一个数组 NodeId 时按下标合并；
- 支持的类型：Float、Int16、Boolean 及其一维数组；出现其它类型立即报错，不猜测；
- nsu 地址按 URI 注册命名空间；--pad-namespaces N 先注册 N 个占位 URI，使案例 URI 的索引不是 2，
  用于检验客户端是否按 URI 解析索引；
- 不含转换逻辑，也没有自动变化；节点值只由测试端以 OPC UA 客户端写入。
用法：python3 opcua_fixed_source.py [--case 案例] [--port N] [--pad-namespaces 3] [--group 选择值]
"""
import argparse
import asyncio
import csv
import logging
import re
import signal
import sys
from pathlib import Path
from urllib.parse import urlparse

from zinc_common import REPO, case_config, emit, require_free, sim_config

SUPPORTED = ("Float", "Int16", "Boolean")


def source_cfg(case):
    src = ((case.get("fixed_sources") or {}).get("opcua") or {})
    if not src:
        sys.exit(f"❌ 案例 {case['case_id']} 没有登记 OPC UA 固定数据源的取点方式")
    return src


def load_nodes(case, group=None):
    """按案例配置选行并合并数组元素行；返回按 NodeId 去重后的节点定义。"""
    src = source_cfg(case)
    sel = src.get("selector") or {}
    col, want = sel.get("column"), (group or sel.get("value"))
    addr_col, type_col = src["address_column"], src["type_column"]
    nodes = {}
    csv_path = Path(src["points_csv"])
    if not csv_path.is_absolute():
        csv_path = REPO / csv_path
    with open(csv_path, encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if col and r.get(col) != want:
                continue
            addr = (r.get(addr_col) or "").strip()
            if not addr:
                continue
            m = re.match(r"^nsu=([^;]+);s=(.+)$", addr)
            if not m:
                sys.exit(f"❌ 行 {r.get('exp_row_id') or r.get('point_id')} 的地址不是 nsu 字符串标识形式：{addr}")
            t = (r.get(type_col) or "").strip()
            am = re.match(r"^(\w+)\[(\d+)\]$", t)
            typ = am.group(1) if am else t
            length = int(am.group(2)) if am else None
            dims = (r.get("opcua_array_dimensions") or "").strip()
            if dims and not length:
                length = int(re.sub(r"[^0-9]", "", dims) or 0) or None
            cur = nodes.setdefault(addr, {"address": addr, "uri": m.group(1), "identifier": m.group(2),
                                          "type": typ, "length": length, "rows": 0})
            cur["rows"] += 1
            if (cur["type"], cur["length"]) != (typ, length):
                sys.exit(f"❌ 同一节点 {addr} 的类型或长度不一致：{(cur['type'], cur['length'])} vs {(typ, length)}")
    return list(nodes.values())


async def run(a):
    from asyncua import Server, ua
    case = case_config(a.case, requirements=a.requirements)
    key = source_cfg(case).get("config_key", "opcua_source")
    cfg = sim_config(key, case["requirements"])
    url = a.endpoint or cfg["endpoint"]
    u = urlparse(url)
    port = a.port or u.port
    url = f"opc.tcp://{u.hostname}:{port}"
    require_free([port], "OPC UA 固定数据源")
    nodes = load_nodes(case, a.group)
    if not nodes:
        sys.exit(f"❌ 案例 {case['case_id']} 的点位表中没有符合条件的源节点")
    uris = sorted({n["uri"] for n in nodes})
    if uris != [cfg["namespace_uri"]]:
        sys.exit(f"❌ 点位表命名空间 {uris} 与 simulation_config.{key}.namespace_uri 不一致")
    bad = [n["address"] for n in nodes if n["type"] not in SUPPORTED]
    if bad:
        sys.exit(f"❌ 固定数据源暂不支持这些节点的类型：{bad[:5]}")
    srv = Server()
    await srv.init()
    srv.set_endpoint(url)
    srv.set_security_policy([ua.SecurityPolicyType.NoSecurity])
    for i in range(a.pad_namespaces):
        await srv.register_namespace(f"urn:example:fixture-pad:{i}")
    idx = await srv.register_namespace(cfg["namespace_uri"])
    objs = srv.get_objects_node()
    vt = {"Float": ua.VariantType.Float, "Int16": ua.VariantType.Int16,
          "Boolean": ua.VariantType.Boolean}
    zero = {"Float": 0.0, "Int16": 0, "Boolean": False}
    for n in sorted(nodes, key=lambda x: x["identifier"]):
        init = [zero[n["type"]]] * n["length"] if n["length"] else zero[n["type"]]
        var = await objs.add_variable(f"ns={idx};s={n['identifier']}", n["identifier"],
                                      ua.Variant(init, vt[n["type"]]))
        if n["length"]:
            await var.write_value_rank(1)
            await var.write_array_dimensions([n["length"]])
        await var.set_writable(True)
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for s in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(s, stop.set)
    async with srv:
        emit({"event": "serving", "role": "fixed_fixture_opcua_source", "case_id": case["case_id"],
              "endpoint": url, "namespace_uri": cfg["namespace_uri"], "namespace_index": idx,
              "pad_namespaces": a.pad_namespaces,
              "node_ids": [n["address"] for n in sorted(nodes, key=lambda x: x["identifier"])],
              "types": {n["address"]: (f"{n['type']}[{n['length']}]" if n["length"] else n["type"])
                        for n in nodes},
              "conversion_logic": False})
        await stop.wait()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--case", default=None, help="案例名或 case.json 路径，默认原案例")
    ap.add_argument("--requirements", default=None)
    ap.add_argument("--endpoint", default="")
    ap.add_argument("--port", type=int, default=0)
    ap.add_argument("--pad-namespaces", type=int, default=3)
    ap.add_argument("--group", default=None, help="覆盖案例配置里的选行取值")
    a = ap.parse_args()
    logging.basicConfig(level=logging.WARNING)
    logging.getLogger("asyncua").setLevel(logging.ERROR)
    asyncio.run(run(a))


if __name__ == "__main__":
    main()
