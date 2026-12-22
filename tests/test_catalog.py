import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import biblioteca


class CatalogTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.db = self.root / "state" / "biblioteca.db"
        self.old = self.root / "legacy.db"
        self.addCleanup(patch.stopall)
        patch.object(biblioteca, "DB_PATH", self.db).start()
        patch.object(biblioteca, "BASES_ANTERIORES", [self.old]).start()

    def test_add_and_remove_keeps_file(self):
        biblioteca.iniciar_db()
        book = self.root / "sample.epub"
        book.write_bytes(b"synthetic ebook")
        biblioteca.nuevo_libro(" Example ", str(book))
        rows = biblioteca.listar_libros()
        self.assertEqual(len(rows), 1)
        ident, title, path = rows[0]
        self.assertEqual(title, "Example")
        self.assertEqual(path, str(book.resolve()))
        self.assertTrue(biblioteca.eliminar_libro(ident))
        self.assertEqual(biblioteca.listar_libros(), [])
        self.assertTrue(book.exists())
        self.assertFalse(biblioteca.eliminar_libro(ident))

    def test_validation(self):
        biblioteca.iniciar_db()
        with self.assertRaises(ValueError):
            biblioteca.nuevo_libro("", "/file")
        with self.assertRaises(FileNotFoundError):
            biblioteca.nuevo_libro("Example", str(self.root / "missing.epub"))

    def test_legacy_migration_preserves_original(self):
        with sqlite3.connect(self.old) as con:
            con.execute("CREATE TABLE libros (id INTEGER PRIMARY KEY, titulo TEXT NOT NULL)")
            con.execute("INSERT INTO libros VALUES (1, 'Legacy')")
        biblioteca.iniciar_db()
        self.assertEqual(biblioteca.listar_libros(), [(1, "Legacy", None)])
        with sqlite3.connect(self.old) as con:
            self.assertEqual(con.execute("SELECT titulo FROM libros").fetchone(), ("Legacy",))

    def test_idempotent_init(self):
        biblioteca.iniciar_db()
        biblioteca.iniciar_db()
        self.assertEqual(biblioteca.listar_libros(), [])


if __name__ == "__main__":
    unittest.main()
