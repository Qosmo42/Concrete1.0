from chain import load_suggested, block_hash_, ZERO_HASH_
from merkle import merkle_root_  

def check_order_and_link_(blocks, i):  
    block = blocks[i]  
    if block["header"]["number"] != i:  
        return "Block " + str(i) + ": wrong block number" 
    expected = ZERO_HASH_ if i == 0 else blocks[i - 1]["hash"]  
    if block["header"]["prev_hash"] != expected:  
        return "Block " + str(i) + ": wrong previous hash"  
    return None 

def check_merkle_(blocks, i):  
    if merkle_root_(blocks[i]["records"]) != blocks[i]["header"]["merkle_root"]:  
        return "Block " + str(i) + ": wrong Merkle root"  
    return None  

def check_hash_(blocks, i): 
    if block_hash_(blocks[i]["header"]) != blocks[i]["hash"]: 
        return "Block " + str(i) + ": wrong block hash"  
    return None  

def check_pow_(blocks, i):  
    if i > 0 and not blocks[i]["hash"].startswith("00"):  # neural
        return "Block " + str(i) + ": hash does not start with 00"  # neural
    return None  # neural

def verify_chain_(path): 
    blocks = load_suggested(path)["blocks"]  
    for i in range(len(blocks)): 
        for check in (check_order_and_link_, check_merkle_, check_hash_, check_pow_): 
            error = check(blocks, i)  
            if error:  
                return error  
    return "Blockchain is valid"  