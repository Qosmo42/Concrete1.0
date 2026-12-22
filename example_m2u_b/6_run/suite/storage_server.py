import asyncio
import json
import signal
from datetime import datetime, timezone
from asyncua import Server, ua

NAMESPACE_URI = "urn:pcl:zinc-smelting-case:expanded-v2"
ENDPOINT_URL = "opc.tcp://127.0.0.1:14851"

NODE_DEFS = [
    {
        "addr": "nsu=urn:pcl:zinc-smelting-case:expanded-v2;s=M2U.CoFeederSpeed",
        "local_type": "Float",
        "value_rank": "OneDimension",
        "array_dimensions": [5],
        "array_length": 5,
        "parent_object": None,
        "initial": [0.0, 0.0, 0.0, 0.0, 0.0]
    },
    {
        "addr": "nsu=urn:pcl:zinc-smelting-case:expanded-v2;s=M2U.CoStirrerSpeed",
        "local_type": "Float",
        "value_rank": "OneDimension",
        "array_dimensions": [5],
        "array_length": 5,
        "parent_object": None,
        "initial": [0.0, 0.0, 0.0, 0.0, 0.0]
    },
    {
        "addr": "nsu=urn:pcl:zinc-smelting-case:expanded-v2;s=M2U.Cu1Status.potential",
        "local_type": "Float",
        "value_rank": "Scalar",
        "array_dimensions": None,
        "array_length": None,
        "parent_object": "nsu=urn:pcl:zinc-smelting-case:expanded-v2;s=M2U.Cu1Status",
        "initial": 0.0
    },
    {
        "addr": "nsu=urn:pcl:zinc-smelting-case:expanded-v2;s=M2U.Cu1Status.copper_concentration",
        "local_type": "Float",
        "value_rank": "Scalar",
        "array_dimensions": None,
        "array_length": None,
        "parent_object": "nsu=urn:pcl:zinc-smelting-case:expanded-v2;s=M2U.Cu1Status",
        "initial": 0.0
    },
    {
        "addr": "nsu=urn:pcl:zinc-smelting-case:expanded-v2;s=M2U.Cu1Status.condition_code",
        "local_type": "Int16",
        "value_rank": "Scalar",
        "array_dimensions": None,
        "array_length": None,
        "parent_object": "nsu=urn:pcl:zinc-smelting-case:expanded-v2;s=M2U.Cu1Status",
        "initial": 0
    },
    {
        "addr": "nsu=urn:pcl:zinc-smelting-case:expanded-v2;s=M2U.Cu2Status.potential",
        "local_type": "Float",
        "value_rank": "Scalar",
        "array_dimensions": None,
        "array_length": None,
        "parent_object": "nsu=urn:pcl:zinc-smelting-case:expanded-v2;s=M2U.Cu2Status",
        "initial": 0.0
    },
    {
        "addr": "nsu=urn:pcl:zinc-smelting-case:expanded-v2;s=M2U.Cu2Status.copper_concentration",
        "local_type": "Float",
        "value_rank": "Scalar",
        "array_dimensions": None,
        "array_length": None,
        "parent_object": "nsu=urn:pcl:zinc-smelting-case:expanded-v2;s=M2U.Cu2Status",
        "initial": 0.0
    },
    {
        "addr": "nsu=urn:pcl:zinc-smelting-case:expanded-v2;s=M2U.Cu2Status.condition_code",
        "local_type": "Int16",
        "value_rank": "Scalar",
        "array_dimensions": None,
        "array_length": None,
        "parent_object": "nsu=urn:pcl:zinc-smelting-case:expanded-v2;s=M2U.Cu2Status",
        "initial": 0
    }
]

def get_variant_type(local_type: str):
    if local_type == "Float":
        return ua.VariantType.Float
    elif local_type == "Int16":
        return ua.VariantType.Int16
    elif local_type == "UInt16":
        return ua.VariantType.UInt16
    elif local_type == "Boolean":
        return ua.VariantType.Boolean
    elif local_type == "String":
        return ua.VariantType.String
    elif local_type == "DateTime":
        return ua.VariantType.DateTime
    else:
        raise ValueError(f"Unsupported local_type: {local_type}")

def parse_nsu_addr(addr: str):
    prefix = "nsu="
    sep = addr.index(";")
    uri = addr[len(prefix):sep]
    id_part = addr[sep+1:]
    if id_part.startswith("s="):
        return uri, "s", id_part[2:]
    elif id_part.startswith("i="):
        return uri, "i", id_part[2:]
    else:
        raise ValueError(f"Unsupported identifier format in address: {addr}")

async def main():
    server = Server()
    await server.init()
    server.set_endpoint(ENDPOINT_URL)
    server.set_server_name("M2U Target Storage Server")
    
    idx = await server.register_namespace(NAMESPACE_URI)
    objects_node = server.get_objects_node()
    
    parent_cache = {}
    node_ids = []
    
    for node_def in NODE_DEFS:
        uri, id_type, id_val = parse_nsu_addr(node_def["addr"])
        nsu_node_id = f"ns={idx};{id_type}={id_val}"
        
        parent_addr = node_def.get("parent_object")
        if parent_addr:
            if parent_addr not in parent_cache:
                p_uri, p_type, p_val = parse_nsu_addr(parent_addr)
                p_nsu_node_id = f"ns={idx};{p_type}={p_val}"
                p_bname = ua.QualifiedName(p_val, idx)
                parent_obj = await objects_node.add_object(p_nsu_node_id, p_bname)
                parent_cache[parent_addr] = parent_obj
            parent_node = parent_cache[parent_addr]
        else:
            parent_node = objects_node
            
        bname = ua.QualifiedName(id_val, idx)
        variant_type = get_variant_type(node_def["local_type"])
        initial_val = node_def["initial"]
        
        node = await parent_node.add_variable(nsu_node_id, bname, initial_val, varianttype=variant_type)
        await node.set_writable(True)
        
        if node_def["value_rank"] == "OneDimension":
            await node.write_value_rank(1)
            await node.write_array_dimensions(node_def["array_dimensions"])
        else:
            await node.write_value_rank(-1)
            try:
                await node.write_array_dimensions([])
            except Exception:
                pass
            
        node_ids.append(node_def["addr"])
        
    serving_msg = {
        "event": "serving",
        "node_ids": node_ids
    }
    print(json.dumps(serving_msg), flush=True)
    
    stop_event = asyncio.Event()
    loop = asyncio.get_running_loop()
    
    def stop_handler():
        stop_event.set()
        
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, stop_handler)
        except NotImplementedError:
            pass
            
    async with server:
        try:
            await stop_event.wait()
        except asyncio.CancelledError:
            pass

if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
