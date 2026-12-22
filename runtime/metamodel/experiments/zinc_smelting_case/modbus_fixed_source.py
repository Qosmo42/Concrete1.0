#!/usr/bin/env python3
"""锌冶炼案例 M2U 固定 Modbus 数据源（固定装置，测试工具，不由 Agent 生成，不进图谱）。

- 按案例配置的 simulation_config.<modbus 配置键> 提供服务：host、port、unit_id 默认取自需求文件，
  可用命令行覆盖；保持寄存器与线圈都从 PDU 地址 0 起，zero_mode=True，请求地址即数据块下标；
- 区域容量：案例配置写明 capacity_from_config 时取需求文件的容量字段（保持寄存器、线圈各一个），
  否则用案例配置里的固定值；命令行 --regs/--coils 可覆盖；
- 不含任何转换逻辑，也没有自动变化线程；内容只由测试端经标准 Modbus 写入改变，
  或由 --init 初始化：既接受旧的扁平写法 {"<PDU地址>": <字值>}（保持寄存器），
  也接受 {"holding_registers": {...}, "coils": {"<PDU地址>": true|false}}；
- 监听确认可连接后打印一行 JSON：{"event": "serving", ...}。
用法：python3 modbus_fixed_source.py [--case 案例] [--port N] [--host H] [--regs N] [--coils N] [--init init.json]
"""
import argparse
import json
import logging
import sys
import threading
import time

from pymodbus.datastore import ModbusSequentialDataBlock, ModbusServerContext, ModbusSlaveContext
from pymodbus.server import StartTcpServer

from zinc_common import case_config, emit, port_listening, require_free, sim_config


def load_init(path):
    """返回 (保持寄存器字典, 线圈字典)；兼容旧的扁平写法。"""
    doc = json.loads(open(path, encoding="utf-8").read())
    if any(k in doc for k in ("holding_registers", "coils")):
        hr = {int(k): int(v) & 0xFFFF for k, v in (doc.get("holding_registers") or {}).items()}
        co = {int(k): bool(v) for k, v in (doc.get("coils") or {}).items()}
        return hr, co
    return {int(k): int(v) & 0xFFFF for k, v in doc.items()}, {}


def capacities(case, cfg, a):
    """区域容量：案例配置指定从需求文件取时按字段名取，否则用案例配置里的固定值。"""
    src = (case.get("fixed_sources") or {}).get("modbus") or {}
    frm = src.get("capacity_from_config") or {}
    regs = a.regs if a.regs else (cfg[frm["holding_registers"]] if "holding_registers" in frm
                                  else src.get("holding_registers", 300))
    coils = a.coils if a.coils is not None else (cfg[frm["coils"]] if "coils" in frm
                                                 else src.get("coils", 0))
    return int(regs), int(coils)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--case", default=None, help="案例名或 case.json 路径，默认原案例")
    ap.add_argument("--requirements", default=None, help="显式指定需求文件，覆盖案例配置")
    ap.add_argument("--host", default=None)
    ap.add_argument("--port", type=int, default=0)
    ap.add_argument("--unit-id", type=int, default=0)
    ap.add_argument("--regs", type=int, default=0)
    ap.add_argument("--coils", type=int, default=None)
    ap.add_argument("--init", help="JSON 文件：扁平 {\"<PDU地址>\": <字值>} 或 {holding_registers, coils}")
    a = ap.parse_args()
    case = case_config(a.case, requirements=a.requirements)
    key = ((case.get("fixed_sources") or {}).get("modbus") or {}).get("config_key", "modbus_source")
    cfg = sim_config(key, case["requirements"])
    host = a.host or cfg["host"]
    port = a.port or cfg["port"]
    unit = a.unit_id or cfg["unit_id"]
    regs, coils = capacities(case, cfg, a)
    require_free([port], "Modbus 固定数据源")
    hr_init, co_init = load_init(a.init) if a.init else ({}, {})
    values = [0] * regs
    for k, v in hr_init.items():
        values[k] = v
    kw = {"hr": ModbusSequentialDataBlock(0, values), "zero_mode": True}
    if coils:
        bits = [False] * coils
        for k, v in co_init.items():
            bits[k] = v
        kw["co"] = ModbusSequentialDataBlock(0, bits)
    slave = ModbusSlaveContext(**kw)
    context = ModbusServerContext(slaves={unit: slave}, single=False)
    logging.basicConfig(level=logging.WARNING)

    def announce():
        end = time.time() + 30
        while time.time() < end:
            if port_listening(port, host):
                emit({"event": "serving", "role": "fixed_fixture_modbus_source", "case_id": case["case_id"],
                      "host": host, "port": port, "unit_id": unit, "holding_registers": regs,
                      "coils": coils, "address_base": "pdu_0", "conversion_logic": False})
                return
            time.sleep(0.2)
        emit({"event": "serving_timeout", "port": port})

    threading.Thread(target=announce, daemon=True).start()
    StartTcpServer(context=context, address=(host, port))


if __name__ == "__main__":
    sys.exit(main())
