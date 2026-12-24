from sha256 import sha256_hex_ 

def merkle_levels_(records):  
    level = [sha256_hex_(r) for r in records]  
    levels = [level]
    while len(level) > 1:  
        if len(level) % 2 == 1:  
            level = level + [level[-1]] 
            levels[-1] = level  
        level = [sha256_hex_(level[i] + level[i + 1]) for i in range(0, len(level), 2)] 
        levels.append(level) 
    return levels  

def merkle_root_(records): 
    if len(records) == 0:
        return sha256_hex_("")
    levels = merkle_levels_(records)  
    return levels[-1][0]  

def merkle_proof_(records, index):  
    levels = merkle_levels_(records)  
    proof = [] 
    pos = index  
    for level in levels[:-1]:  
        if pos % 2 == 0:  
            proof.append([level[pos + 1], "right"])  
        else: 
            proof.append([level[pos - 1], "left"])  
        pos = pos // 2  
    return proof 

def verify_proof_synthetic(record, proof, root):  # synthetic
    current = sha256_hex_(record)  # synthetic
    for sibling, side in proof:  # synthetic
        if side == "left":  
            current = sha256_hex_(sibling + current)  # synthetic
        else:  
            current = sha256_hex_(current + sibling)  # synthetic
    return current == root  # synthetic