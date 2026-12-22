import asyncio
import logging
import signal
import struct
import sys
import time
from asyncua import Client, ua
from snap7.client import Client as S7Client
from snap7 import util as s7_util

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    stream=sys.stdout,
)
logger = logging.getLogger("U2S-B")

OPCUA_ENDPOINT = "opc.tcp://127.0.0.1:14852"
NAMESPACE_URI = "urn:pcl:zinc-smelting-case:expanded-v2"

S7_HOST = "127.0.0.1"
S7_PORT = 10112
S7_RACK = 0
S7_SLOT = 1
S7_DB_NUMBER = 6

EXECUTION_CYCLE_MS = 1000
MAX_RETRY = 3

SOURCE_BINDINGS = {
    "CoConcentrationSet": {
        "node_id": "nsu=urn:pcl:zinc-smelting-case:expanded-v2;s=U2S.CoConcentrationSet",
        "array_length": 5,
    },
    "CoPotentialSet": {
        "node_id": "nsu=urn:pcl:zinc-smelting-case:expanded-v2;s=U2S.CoPotentialSet",
        "array_length": 5,
    },
}

TARGET_BINDINGS = [
    {"name": "co_potential_set_e0", "source": "CoPotentialSet", "index": 0, "byte_offset": 1248},
    {"name": "co_potential_set_e1", "source": "CoPotentialSet", "index": 1, "byte_offset": 1252},
    {"name": "co_potential_set_e2", "source": "CoPotentialSet", "index": 2, "byte_offset": 1256},
    {"name": "co_potential_set_e3", "source": "CoPotentialSet", "index": 3, "byte_offset": 1260},
    {"name": "co_potential_set_e4", "source": "CoPotentialSet", "index": 4, "byte_offset": 1264},
    {"name": "co_concentration_set_e0", "source": "CoConcentrationSet", "index": 0, "byte_offset": 1268},
    {"name": "co_concentration_set_e1", "source": "CoConcentrationSet", "index": 1, "byte_offset": 1272},
    {"name": "co_concentration_set_e2", "source": "CoConcentrationSet", "index": 2, "byte_offset": 1276},
    {"name": "co_concentration_set_e3", "source": "CoConcentrationSet", "index": 3, "byte_offset": 1280},
    {"name": "co_concentration_set_e4", "source": "CoConcentrationSet", "index": 4, "byte_offset": 1284},
]


class U2SConverter:
    def __init__(self):
        self.running = True
        self.opcua_client = None
        self.s7_client = None
        self.namespace_index = None

    def stop(self):
        self.running = False

    async def connect_opcua(self):
        self.opcua_client = Client(url=OPCUA_ENDPOINT, timeout=4)
        await self.opcua_client.connect()
        self.namespace_index = await self.opcua_client.get_namespace_index(NAMESPACE_URI)
        logger.info(f"Connected to OPC UA at {OPCUA_ENDPOINT}, namespace index: {self.namespace_index}")

    async def disconnect_opcua(self):
        if self.opcua_client:
            try:
                await self.opcua_client.disconnect()
            except Exception:
                pass
            self.opcua_client = None

    def connect_s7(self):
        self.s7_client = S7Client()
        self.s7_client.connect(S7_HOST, S7_RACK, S7_SLOT, S7_PORT)
        logger.info(f"Connected to S7 target at {S7_HOST}:{S7_PORT}")

    def disconnect_s7(self):
        if self.s7_client:
            try:
                if self.s7_client.get_connected():
                    self.s7_client.disconnect()
            except Exception:
                pass
            try:
                self.s7_client.destroy()
            except Exception:
                pass
            self.s7_client = None

    async def acquire(self):
        arrays = {}
        for name, binding in SOURCE_BINDINGS.items():
            node_id_str = f"ns={self.namespace_index};s={binding['node_id'].split('s=')[1]}"
            node = self.opcua_client.get_node(node_id_str)
            value = await node.read_value()
            if not isinstance(value, list):
                raise ValueError(f"Node {name} expected array, got {type(value)}")
            if len(value) != binding["array_length"]:
                raise ValueError(f"Node {name} expected length {binding['array_length']}, got {len(value)}")
            arrays[name] = value
        return arrays

    def transform(self, arrays):
        results = []
        for target in TARGET_BINDINGS:
            arr = arrays[target["source"]]
            val = float(arr[target["index"]])
            results.append((target, val))
        return results

    def deliver(self, results):
        for target, val in results:
            byte_offset = target["byte_offset"]
            data = bytearray(struct.pack(">f", val))
            self.s7_client.db_write(S7_DB_NUMBER, byte_offset, data)
            logger.debug(f"Wrote {val} to DB{S7_DB_NUMBER}.DBD{byte_offset}")

    async def run_cycle(self):
        arrays = await self.acquire()
        results = self.transform(arrays)
        self.deliver(results)
        logger.info("Cycle completed successfully")

    async def run(self):
        while self.running:
            try:
                if not self.opcua_client:
                    await self.connect_opcua()
                if not self.s7_client or not self.s7_client.get_connected():
                    self.connect_s7()

                await self.run_cycle()

            except Exception as e:
                logger.error(f"Error in cycle: {e}")
                await self.disconnect_opcua()
                self.disconnect_s7()
                for attempt in range(MAX_RETRY):
                    if not self.running:
                        break
                    logger.info(f"Retry attempt {attempt + 1}/{MAX_RETRY}")
                    await asyncio.sleep(EXECUTION_CYCLE_MS / 1000.0)
                    try:
                        if not self.opcua_client:
                            await self.connect_opcua()
                        if not self.s7_client or not self.s7_client.get_connected():
                            self.connect_s7()
                        await self.run_cycle()
                        break
                    except Exception as retry_err:
                        logger.error(f"Retry failed: {retry_err}")
                        await self.disconnect_opcua()
                        self.disconnect_s7()
                else:
                    logger.error("Max retries reached, continuing to next cycle")

            if self.running:
                await asyncio.sleep(EXECUTION_CYCLE_MS / 1000.0)

        await self.disconnect_opcua()
        self.disconnect_s7()


async def main():
    converter = U2SConverter()

    def shutdown_handler():
        logger.info("Shutdown signal received")
        converter.stop()

    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, shutdown_handler)
        except NotImplementedError:
            pass

    await converter.run()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
