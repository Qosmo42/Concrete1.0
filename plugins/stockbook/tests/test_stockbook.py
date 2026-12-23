import csv
import pathlib
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import stockbook_core as c

class StockBookTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.path=pathlib.Path(self.temp.name)/"inventory.sqlite3"
        self.db=c.Inventory(self.path)
    def tearDown(self):
        self.db.close()
        self.temp.cleanup()

    def test_gtin_validation(self):
        for value in ("5000394203822","5010038593370","036000291452","00000000"):
            self.assertTrue(c.valid_gtin(value),value)
        for value in ("5000394203823","abc-123","https://example.com","１２３４５６７８"):
            self.assertFalse(c.valid_gtin(value),value)

    def test_create_update_persistence(self):
        r=self.db.save("00001234","Battery",brand="Example",quantity="4",location="Box A",price="2.50")
        self.assertEqual(r["price_pence"],250)
        self.db.save("00001234","Battery",brand="Example",quantity="5",location="Box B",price="2.50")
        self.assertEqual(len(self.db.list()),1)
        other=c.Inventory(self.path)
        try:self.assertEqual(other.get("00001234")["quantity"],5)
        finally:other.close()

    def test_search_and_manual_code(self):
        self.db.save("RAIL-001","Contactor",quantity="1",location="Rack 2")
        self.db.save("RAIL-002","Relay",quantity="2",location="Rack 1")
        self.assertEqual(self.db.list("rack 2")[0]["code"],"RAIL-001")
        self.assertEqual(self.db.list("%"),[])
        self.assertEqual(len(self.db.list("rail")),2)

    def test_delete(self):
        self.db.save("A","Test")
        self.db.delete("A")
        self.assertIsNone(self.db.get("A"))

    def test_invalid_values(self):
        for price in ("-1","nan","1.234","infinity"):
            with self.assertRaises(ValueError):c.price_to_pence(price)
        self.assertIsNone(c.price_to_pence(""))
        self.assertEqual(c.price_to_pence("1.20"),120)
        for qty in ("-1","1.5"):
            with self.assertRaises(ValueError):self.db.save("A","Test",quantity=qty)
        with self.assertRaises(ValueError):self.db.save("A","")
        with self.assertRaises(ValueError):c.clean_code("abc\nxyz")

    def test_csv_export(self):
        self.db.save("000123","=UNSAFE()",quantity=1,price="1.20",source="Manual")
        path=pathlib.Path(self.temp.name)/"export.csv"
        self.db.export(path)
        with path.open(encoding="utf-8-sig") as f: rows=list(csv.reader(f))
        self.assertEqual(rows[1][0],"000123")
        self.assertEqual(rows[1][1],"'=UNSAFE()")
        self.assertEqual(rows[1][5],"1.20")

    def test_openfacts(self):
        def fetch(url):
            self.assertIn("5000394203822",url)
            self.assertIn("product_type=all",url)
            return {"product":{"product_name":"Battery","brands":"Example"}}
        self.assertEqual(c.lookup("5000394203822","Open Facts",fetch)["source"],"Open Facts (ODbL)")

    def test_upc(self):
        result={"items":[{"ean":"12345678","title":"Wrong"},
                         {"ean":"5000394203822","title":"AAA batteries","brand":"Duracell"}]}
        item=c.lookup("5000394203822","UPCitemdb",lambda url:result)
        self.assertEqual(item["name"],"AAA batteries")

    def test_no_network_for_custom_code_or_offline(self):
        def fail(url):self.fail("Unexpected network lookup")
        self.assertIsNone(c.lookup("https://example.com","Open Facts",fail))
        self.assertIsNone(c.lookup("5000394203822","Offline",fail))
        self.assertIsNone(c.lookup("5000394203823","UPCitemdb",fail))

    def test_scanner_adapter(self):
        with patch("stockbook_core.subprocess.run",return_value=subprocess.CompletedProcess([],0,b"5000394203822",b"")) as run:
            self.assertEqual(c.scan("/usr/sbin/f5m-scan"),"5000394203822")
            self.assertEqual(run.call_args.args[0],["sudo","-n","/usr/sbin/f5m-scan"])
        with patch("stockbook_core.subprocess.run",return_value=subprocess.CompletedProcess([],2,b"",b"")):
            with self.assertRaisesRegex(RuntimeError,"No barcode"):c.scan("/usr/sbin/f5m-scan")

if __name__=="__main__":unittest.main()
