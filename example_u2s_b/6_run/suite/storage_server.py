import ctypes
import json
import signal
import sys
import time
import threading
from datetime import datetime, timezone

from snap7.server import Server
from snap7.type import SrvArea

DB_NUMBER = 6
DB_SIZE_BYTES = 1288
HOST = "127.0.0.1"
PORT = 10112
RACK = 0
SLOT = 1

TARGET_OBJECTS = [
    {"address": "DB6.DBD1248", "byte_offset": 1248, "size_bytes": 4},
    {"address": "DB6.DBD1252", "byte_offset": 1252, "size_bytes": 4},
    {"address": "DB6.DBD1256", "byte_offset": 1256, "size_bytes": 4},
    {"address": "DB6.DBD1260", "byte_offset": 1260, "size_bytes": 4},
    {"address": "DB6.DBD1264", "byte_offset": 1264, "size_bytes": 4},
    {"address": "DB6.DBD1268", "byte_offset": 1268, "size_bytes": 4},
    {"address": "DB6.DBD1272", "byte_offset": 1272, "size_bytes": 4},
    {"address": "DB6.DBD1276", "byte_offset": 1276, "size_bytes": 4},
    {"address": "DB6.DBD1280", "byte_offset": 1280, "size_bytes": 4},
    {"address": "DB6.DBD1284", "byte_offset": 1284, "size_bytes": 4},
]

def validate_bindings():
    for obj in TARGET_OBJECTS:
        start = obj["byte_offset"]
        end = start + obj["size_bytes"]
        if start < 0 or end > DB_SIZE_BYTES:
            print(f"FATAL: Binding {obj['address']} out of bounds.", file=sys.stderr)
            sys.exit(1)

def monitor_changes(srv, buf, stop_event):
    snapshots = {obj["address"]: bytes(buf[obj["byte_offset"]:obj["byte_offset"]+obj["size_bytes"]]) for obj in TARGET_OBJECTS}
    while not stop_event.is_set():
        time.sleep(1)
        for obj in TARGET_OBJECTS:
            addr = obj["address"]
            offset = obj["byte_offset"]
            size = obj["size_bytes"]
            current = bytes(buf[offset:offset+size])
            if current != snapshots[addr]:
                snapshots[addr] = current
                payload_hex = current.hex()
                ts = datetime.now(timezone.utc).isoformat()
                print(json.dumps({"event": "stored", "address": addr, "payload": payload_hex, "at": ts}), flush=True)

def main():
    validate_bindings()

    srv = Server(log=False)
    buf = (ctypes.c_ubyte * DB_SIZE_BYTES)()
    srv.register_area(SrvArea.DB, DB_NUMBER, buf)

    srv.start(tcp_port=PORT)

    addresses = [obj["address"] for obj in TARGET_OBJECTS]
    print(json.dumps({
        "event": "serving",
        "db_number": DB_NUMBER,
        "db_size_bytes": DB_SIZE_BYTES,
        "addresses": addresses
    }), flush=True)

    stop_event = threading.Event()
    monitor_thread = threading.Thread(target=monitor_changes, args=(srv, buf, stop_event), daemon=True)
    monitor_thread.start()

    def shutdown(signum, frame):
        stop_event.set()
        time.sleep(1.1)
        try:
            srv.stop()
        except Exception:
            pass
        try:
            srv.destroy()
        except Exception:
            pass
        sys.exit(0)

    signal.signal(signal.SIGINT, shutdown)
    signal.signal(signal.SIGTERM, shutdown)

    while True:
        time.sleep(10)

if __name__ == "__main__":
    main()
