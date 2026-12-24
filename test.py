import json  
import os  
import tempfile  
import unittest  
from sha256 import sha256_hex_, count_diff_bits_
from merkle import merkle_root_, merkle_proof_, verify_proof_synthetic  
from chain import new_file_suggested, add_record_suggested, load_suggested, save_
from mining import mine  
from verify import verify_chain_

class TestHash_(unittest.TestCase):  
    def test_empty_artifact(self):  
        self.assertEqual(sha256_hex_(""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855")  
    def test_abc_artifact(self): 
        self.assertEqual(sha256_hex_("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")  
    def test_56_chars_artifact(self): 
        text = "abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq" 
        self.assertEqual(sha256_hex_(text), "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1")  
    def test_avalanche_artifact(self): 
        d = count_diff_bits_(sha256_hex_("abc"), sha256_hex_("abd")) 
        self.assertTrue(80 < d < 180) 

class TestMerkle_generated(unittest.TestCase):  # [AI]
    def test_two_artifact(self):  # [AI]
        self.assertEqual(merkle_root_(["a", "b"]), "62af5c3cb8da3e4f25061e829ebeea5c7513c54949115b1acc225930a90154da")  # [AI]
    def test_three_artifact(self):  # [AI]
        self.assertEqual(merkle_root_(["a", "b", "c"]), "0bdf27bf7ec894ca7cadfe491ec1a3ece840f117989e8c5e9bd7086467bf6c38")  # [AI]
    def test_single_artifact(self):  # [AI]
        self.assertEqual(merkle_root_(["a"]), sha256_hex_("a"))  # [AI]
    def test_proof_artifact(self):  # [AI]
        recs = ["r1", "r2", "r3", "r4", "r5"]  # [AI]
        root = merkle_root_(recs)  # [AI]
        for i, r in enumerate(recs):  # [AI]
            self.assertTrue(verify_proof_synthetic(r, merkle_proof_(recs, i), root))  # [AI]
        self.assertFalse(verify_proof_synthetic("fake", merkle_proof_(recs, 0), root))  # [AI]

class TestChain_generated(unittest.TestCase):  # [AI]
    def setUp(self):  # [AI]
        self.path = os.path.join(tempfile.mkdtemp(), "chain.json")  # [AI]
        new_file_suggested(self.path, "genesis")  # [AI]
    def test_mine_and_verify_artifact(self):  # [AI]
        add_record_suggested(self.path, "Alice -> Bob: 30")  # [AI]
        block = mine(self.path, "Miner1")  # [AI]
        self.assertTrue(block["hash"].startswith("00"))  # [AI]
        self.assertEqual(len(block["records"]), 2)  # [AI]
        self.assertEqual(load_suggested(self.path)["pending"], [])  # [AI]
        self.assertEqual(verify_chain_(self.path), "Blockchain is valid")  # [AI]
    def test_tamper_record_artifact(self):  # [AI]
        add_record_suggested(self.path, "Alice -> Bob: 30")  # [AI]
        mine(self.path, "Miner1")  # [AI]
        mine(self.path, "Miner2")  # [AI]
        data = load_suggested(self.path)  # [AI]
        data["blocks"][1]["records"][1] = "Alice -> Bob: 3000"  # [AI]
        save_(self.path, data)  # [AI]
        self.assertEqual(verify_chain_(self.path), "Block 1: wrong Merkle root")  # [AI]
    def test_tamper_link_artifact(self):  # [AI]
        mine(self.path, "Miner1")  # [AI]
        data = load_suggested(self.path)  # [AI]
        data["blocks"][1]["header"]["prev_hash"] = "1" * 64  # [AI]
        save_(self.path, data)  # [AI]
        self.assertEqual(verify_chain_(self.path), "Block 1: wrong previous hash")  # [AI]

if __name__ == "__main__": 
    unittest.main()  