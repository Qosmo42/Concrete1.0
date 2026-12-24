import json
import time
from pathlib import Path

p = Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa\demo-data\data\store.json")
data = json.loads(p.read_text(encoding="utf-8"))
now = int(time.time() * 1000)
data.setdefault("tools", {})["lab"] = {
    "protocols": [
        {"id": "p_shot_1", "name": "水热法合成", "steps": [
            {"name": "配制前驱液", "minutes": 20},
            {"name": "装釜", "minutes": 10},
            {"name": "水热反应", "minutes": 720},
            {"name": "离心洗涤", "minutes": 30},
        ], "updatedAt": now},
        {"id": "p_shot_2", "name": "电极片制备", "steps": [
            {"name": "称量", "minutes": 8},
            {"name": "研磨", "minutes": 15},
            {"name": "涂布", "minutes": 12},
            {"name": "真空干燥", "minutes": 240},
        ], "updatedAt": now - 3600000},
        {"id": "p_shot_3", "name": "循环伏安测试", "steps": [
            {"name": "装配电池", "minutes": 25},
            {"name": "静置", "minutes": 120},
            {"name": "扫描", "minutes": 45},
        ], "updatedAt": now - 7200000},
    ],
    "experiments": [
        {"id": "e_shot_1", "title": "NCM811 前驱体批次 A", "batch": "A-01", "protocolId": "p_shot_1",
         "status": "running", "startedAt": now - 5400000, "endedAt": 0, "note": ""},
        {"id": "e_shot_2", "title": "极片涂布厚度对比", "batch": "B-02", "protocolId": "p_shot_2",
         "status": "done", "startedAt": now - 86400000, "endedAt": now - 75600000, "note": "80 μm 更均匀"},
        {"id": "e_shot_3", "title": "首圈库仑效率", "batch": "C-01", "protocolId": "p_shot_3",
         "status": "failed", "startedAt": now - 172800000, "endedAt": now - 165600000, "note": "密封圈漏液"},
    ],
    "instruments": [
        {"id": "i_shot_1", "name": "离心机 1 号", "status": "running", "note": "", "startedAt": now - 1200000, "updatedAt": now},
        {"id": "i_shot_2", "name": "真空干燥箱", "status": "dirty", "note": "待清理", "startedAt": 0, "updatedAt": now - 600000},
        {"id": "i_shot_3", "name": "电化学工作站", "status": "idle", "note": "", "startedAt": 0, "updatedAt": now - 3600000},
        {"id": "i_shot_4", "name": "手套箱", "status": "idle", "note": "O2 < 1 ppm", "startedAt": 0, "updatedAt": now - 7200000},
    ],
}
p.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
print("ok")
