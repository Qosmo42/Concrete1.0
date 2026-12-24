import time  
from chain import load_suggested, save_, block_hash_ 
from merkle import merkle_root_

def mine(path, miner):  
    data = load_suggested(path) 
    prev = data["blocks"][-1]  
    records = ["reward  -> " + miner + ": 50"] + data["pending"]  
    root = merkle_root_(records)  
    header = {"number": prev["header"]["number"] + 1, "time": int(time.time()), "prev_hash": prev["hash"], 
                  "merkle_root": root, "miner": miner, "nonce": 0} 
    hash = block_hash_(header)  
    while not hash.startswith("00"):  
        header["nonce"] += 1  
        hash = block_hash_(header) 
    block = {"header": header, "hash": hash, "records": records}  
    data["blocks"].append(block)  
    data["pending"] = []  
    save_(path, data)  
    return block  