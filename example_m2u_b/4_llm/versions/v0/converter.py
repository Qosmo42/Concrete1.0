#!/usr/bin/env python3
import asyncio
import logging
import signal
import struct
import sys

from pymodbus.client import ModbusTcpClient
from asyncua import Client, ua

# --- Configuration ---
MODBUS_HOST = "127.0.0.1"
MODBUS_PORT = 15512
MODBUS_UNIT_ID = 1

OPCUA_ENDPOINT = "opc.tcp://127.0.0.1:14851"
OPCUA_NAMESPACE_URI = "urn:pcl:zinc-smelting-case:expanded-v2"

EXECUTION_CYCLE_MS = 1000
MAX_RETRY = 3

# --- Logging Setup ---
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    stream=sys.stdout,
)
log = logging.getLogger("M2U-Converter")

# --- Modbus Source Mappings ---
# Read group: start address 2000, count 30 (covers 2000-2029)
MODBUS_READ_START = 2000
MODBUS_READ_COUNT = 30

# Mapping definitions: name -> (start_offset_from_2000, count, transform_type, target_node_id, variant_type)
MAPPINGS = [
    {
        "name": "m2u_co_stirrer_speed",
        "offset": 0,
        "count": 10,
        "transform": "float32x5_be",
        "target_node": "M2U.CoStirrerSpeed",
        "variant_type": ua.VariantType.Float,
        "is_array": True,
    },
    {
        "name": "m2u_co_feeder_speed",
        "offset": 10,
        "count": 10,
        "transform": "float32x5_be",
        "target_node": "M2U.CoFeederSpeed",
        "variant_type": ua.VariantType.Float,
        "is_array": True,
    },
    {
        "name": "m2u_cu1_status_potential",
        "offset": 20,
        "count": 2,
        "transform": "float32_be",
        "target_node": "M2U.Cu1Status.potential",
        "variant_type": ua.VariantType.Float,
        "is_array": False,
    },
    {
        "name": "m2u_cu1_status_copper_concentration",
        "offset": 22,
        "count": 2,
        "transform": "float32_be",
        "target_node": "M2U.Cu1Status.copper_concentration",
        "variant_type": ua.VariantType.Float,
        "is_array": False,
    },
    {
        "name": "m2u_cu1_status_condition_code",
        "offset": 24,
        "count": 1,
        "transform": "int16_signed",
        "target_node": "M2U.Cu1Status.condition_code",
        "variant_type": ua.VariantType.Int16,
        "is_array": False,
    },
    {
        "name": "m2u_cu2_status_potential",
        "offset": 25,
        "count": 2,
        "transform": "float32_be",
        "target_node": "M2U.Cu2Status.potential",
        "variant_type": ua.VariantType.Float,
        "is_array": False,
    },
    {
        "name": "m2u_cu2_status_copper_concentration",
        "offset": 27,
        "count": 2,
        "transform": "float32_be",
        "target_node": "M2U.Cu2Status.copper_concentration",
        "variant_type": ua.VariantType.Float,
        "is_array": False,
    },
    {
        "name": "m2u_cu2_status_condition_code",
        "offset": 29,
        "count": 1,
        "transform": "int16_signed",
        "target_node": "M2U.Cu2Status.condition_code",
        "variant_type": ua.VariantType.Int16,
        "is_array": False,
    },
]


class M2UConverter:
    def __init__(self):
        self.mb_client = None
        self.ua_client = None
        self.ua_ns_index = None
        self.shutdown_event = asyncio.Event()

    def setup_signal_handlers(self):
        loop = asyncio.get_running_loop()
        for sig in (signal.SIGINT, signal.SIGTERM):
            try:
                loop.add_signal_handler(sig, self.shutdown_event.set)
            except NotImplementedError:
                # Fallback for platforms where add_signal_handler is not supported
                signal.signal(sig, lambda s, f: self.shutdown_event.set())

    async def connect_modbus(self):
        try:
            self.mb_client = ModbusTcpClient(
                host=MODBUS_HOST,
                port=MODBUS_PORT,
                timeout=5,
            )
            if not self.mb_client.connect():
                self.mb_client = None
                return False
            log.info(f"Connected to Modbus source at {MODBUS_HOST}:{MODBUS_PORT}")
            return True
        except Exception as e:
            log.error(f"Modbus connection failed: {e}")
            self.mb_client = None
            return False

    async def connect_opcua(self):
        try:
            self.ua_client = Client(url=OPCUA_ENDPOINT, timeout=5)
            await self.ua_client.connect()
            self.ua_ns_index = await self.ua_client.get_namespace_index(OPCUA_NAMESPACE_URI)
            log.info(f"Connected to OPC UA target at {OPCUA_ENDPOINT}, namespace index: {self.ua_ns_index}")
            return True
        except Exception as e:
            log.error(f"OPC UA connection failed: {e}")
            self.ua_client = None
            self.ua_ns_index = None
            return False

    async def disconnect(self):
        if self.mb_client:
            self.mb_client.close()
            self.mb_client = None
        if self.ua_client:
            try:
                await self.ua_client.disconnect()
            except Exception:
                pass
            self.ua_client = None

    def read_modbus_data(self):
        if not self.mb_client or not self.mb_client.connected:
            return None
        try:
            result = self.mb_client.read_holding_registers(
                address=MODBUS_READ_START,
                count=MODBUS_READ_COUNT,
                slave=MODBUS_UNIT_ID,
            )
            if result.isError():
                log.error(f"Modbus read error: {result}")
                return None
            return result.registers
        except Exception as e:
            log.error(f"Modbus read exception: {e}")
            return None

    def transform_data(self, registers):
        transformed = []
        for m in MAPPINGS:
            offset = m["offset"]
            count = m["count"]
            words = registers[offset : offset + count]
            
            if m["transform"] == "float32x5_be":
                # 10 words -> 5 float32 (ABCD / big-endian)
                vals = []
                for i in range(5):
                    hi = words[i * 2]
                    lo = words[i * 2 + 1]
                    # Pack as big-endian unsigned int, unpack as float
                    packed = struct.pack(">HH", hi, lo)
                    val = struct.unpack(">f", packed)[0]
                    vals.append(val)
                transformed.append((m, vals))
            elif m["transform"] == "float32_be":
                # 2 words -> 1 float32 (ABCD / big-endian)
                hi = words[0]
                lo = words[1]
                packed = struct.pack(">HH", hi, lo)
                val = struct.unpack(">f", packed)[0]
                transformed.append((m, val))
            elif m["transform"] == "int16_signed":
                # 1 word -> 1 int16 (signed, big-endian)
                val = struct.unpack(">h", struct.pack(">H", words[0]))[0]
                transformed.append((m, val))
        return transformed

    async def write_opcua_data(self, data):
        if not self.ua_client or self.ua_ns_index is None:
            return False
        
        success = True
        for m, value in data:
            node_id_str = f"ns={self.ua_ns_index};s={m['target_node']}"
            try:
                node = self.ua_client.get_node(node_id_str)
                if m["is_array"]:
                    variant = ua.Variant(value, m["variant_type"])
                    await node.write_value(variant)
                else:
                    await node.write_value(value, m["variant_type"])
            except Exception as e:
                log.error(f"Failed to write {m['name']} to {node_id_str}: {e}")
                success = False
        return success

    async def run_cycle(self):
        # Ensure connections
        if not self.mb_client or not self.mb_client.connected:
            if not await self.connect_modbus():
                return
        if not self.ua_client:
            if not await self.connect_opcua():
                return

        # Acquire
        registers = self.read_modbus_data()
        if registers is None:
            log.warning("Failed to read Modbus data, will retry next cycle.")
            # Force reconnect next cycle
            if self.mb_client:
                self.mb_client.close()
                self.mb_client = None
            return

        # Transform
        try:
            data = self.transform_data(registers)
        except Exception as e:
            log.error(f"Transformation error: {e}")
            return

        # Deliver
        if not await self.write_opcua_data(data):
            log.warning("OPC UA write failed, will reconnect next cycle.")
            if self.ua_client:
                try:
                    await self.ua_client.disconnect()
                except Exception:
                    pass
                self.ua_client = None
                self.ua_ns_index = None

    async def run(self):
        self.setup_signal_handlers()
        log.info("Starting M2U Converter...")
        
        while not self.shutdown_event.is_set():
            try:
                await self.run_cycle()
            except Exception as e:
                log.error(f"Unexpected error in cycle: {e}")
            
            try:
                await asyncio.wait_for(
                    self.shutdown_event.wait(),
                    timeout=EXECUTION_CYCLE_MS / 1000.0,
                )
            except asyncio.TimeoutError:
                # Normal timeout, continue to next cycle
                pass

        log.info("Shutting down M2U Converter...")
        await self.disconnect()
        log.info("Shutdown complete.")


def main():
    converter = M2UConverter()
    try:
        asyncio.run(converter.run())
    except KeyboardInterrupt:
        pass

if __name__ == "__main__":
    main()
