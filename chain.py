import json  # suggested
import os  # suggested
import time  # suggested
from sha256 import sha256_hex_  
from merkle import merkle_root_

ZERO_HASH_ = "0" * 64  

def header_text_(header):  
    parts = [str(header["number"]), str(header["time"]), header["prev_hash"], header["merkle_root"], header["miner"], str(header["nonce"])]  
    return "|".join(parts) 

def block_hash_(header): 
    return sha256_hex_(header_text_(header)) 

def make_genesis_(message):  
    records = [message] 
    header = {"number": 0, "time": int(time.time()), "prev_hash": ZERO_HASH_,  
              "merkle_root": merkle_root_(records), "miner": "genesis", "nonce": 0} 
    return {"header": header, "hash": block_hash_(header), "records": records}  

def save_(path, data):  
    tmp = path + ".tmp"  
    with open(tmp, "w", encoding="utf-8") as f:  
        json.dump(data, f, indent=2)  
    os.replace(tmp, path)  

def load_suggested(path):  # suggested
    with open(path, "r", encoding="utf-8") as f:  # suggested
        return json.load(f)  # suggested

def new_file_suggested(path, message):  # suggested
    save_(path, {"blocks": [make_genesis_(message)], "pending": []})  # suggested

def add_record_suggested(path, text):  # suggested
    data = load_suggested(path)  # suggested
    data["pending"].append(text)  # suggested
    save_(path, data)  # suggested