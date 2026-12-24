import os  
import sys  
from chain import load_suggested, new_file_suggested, add_record_suggested  
from mining import mine  
from verify import verify_chain_
from merkle import merkle_proof_, verify_proof_synthetic

def menu(miner, path, count):  
    print("")  
    print("=== My Blockchain ===   author: Aigerim   interface: automatic")
    print("Miner: " + miner + "   file: " + path + "   blocks: " + str(count))  
    print("1. Add a record")  
    print("2. Show waiting records") 
    print("3. Mine")  
    print("4. Verify")  
    print("5. Show blocks and block details")  
    print("6. Check a record with a Merkle proof")  
    print("0. Exit")  

def add(path): 
    text = input("Record (e.g. Alice -> Bob: 30): ").strip()  
    if text: 
        add_record_suggested(path, text)  
        print("Record added")  

def pending_(path):  
    pending = load_suggested(path)["pending"]  
    print("Waiting records: " + str(len(pending)))  
    for i, r in enumerate(pending):  
        print("  " + str(i) + ". " + r)  

def mine_menu(path, miner):  
    block = mine(path, miner)  
    h = block["header"]  
    print("Block number: " + str(h["number"]))  
    print("Records: " + str(len(block["records"])))  
    print("Merkle root: " + h["merkle_root"])  
    print("Nonce found: " + str(h["nonce"]))  
    print("Block hash: " + block["hash"]) 

def verify(path):  
    print(verify_chain_(path))  

def show(path):  
    blocks = load_suggested(path)["blocks"]  
    for b in blocks: 
        h = b["header"]  
        print("#" + str(h["number"]) + " miner=" + h["miner"] + " records=" + str(len(b["records"])) + " nonce=" + str(h["nonce"]) + " hash=" + b["hash"])  
    ask = input("Block number for details (Enter to skip): ").strip() 
    if ask.isdigit() and int(ask) < len(blocks): 
        b = blocks[int(ask)]  
        for k in b["header"]:  
            print("  " + k + ": " + str(b["header"][k]))  
        print("  hash: " + b["hash"])  
        for i, r in enumerate(b["records"]):  
            print("  record " + str(i) + ": " + r)  

def proof(path):  
    blocks = load_suggested(path)["blocks"]  
    bn = input("Block number: ").strip()  
    rn = input("Record index in block: ").strip() 
    if not (bn.isdigit() and rn.isdigit() and int(bn) < len(blocks) and int(rn) < len(blocks[int(bn)]["records"])):  # auto
        print("No such block or record")  
        return 
    block = blocks[int(bn)]  
    record = block["records"][int(rn)]  # auto
    proof = merkle_proof_(block["records"], int(rn))  # auto
    print("Record: " + record)  
    for sibling, side in proof: 
        print("  " + side + ": " + sibling)  
    ok = verify_proof_synthetic(record, proof, block["header"]["merkle_root"])  # auto
    print("Merkle root in header: " + block["header"]["merkle_root"])  # auto
    print("Record belongs to the block" if ok else "Proof FAILED")  # auto

def main():
    miner = sys.argv[1] if len(sys.argv) > 1 else input("Miner name: ").strip()  
    path = sys.argv[2] if len(sys.argv) > 2 else "chain.json"  
    if not os.path.exists(path): 
        new_file_suggested(path, "Genesis: Blockchain Technologies 1, Assignment 1")  
    while True: 
        count = len(load_suggested(path)["blocks"])  
        menu(miner, path, count)  
        choice = input("> ").strip()  
        if choice == "1":  
            add(path)  
        elif choice == "2":  
            pending_(path)  
        elif choice == "3":  
            mine_menu(path, miner)  
        elif choice == "4":  
            verify(path)  
        elif choice == "5": 
            show(path)  
        elif choice == "6": 
            proof(path)  
        elif choice == "0": 
            break  
        else: 
            print("Unknown command")  

if __name__ == "__main__":  
    main()  
