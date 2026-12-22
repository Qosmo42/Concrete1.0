import tempfile
import unittest
import zipfile
from pathlib import Path

from previsualizacion import leer_portada_epub


CONTAINER = """<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="OPS/package.opf"/></rootfiles></container>"""
IMAGE = b"synthetic cover bytes"


class PreviewTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)

    def build_epub(self, opf):
        path = self.root / "fixture.epub"
        with zipfile.ZipFile(path, "w") as archive:
            archive.writestr("META-INF/container.xml", CONTAINER)
            archive.writestr("OPS/package.opf", opf)
            archive.writestr("OPS/images/front.png", IMAGE)
        return path

    def test_epub3_cover_property(self):
        path = self.build_epub("""<package><manifest>
        <item id="front" href="images/front.png" properties="cover-image"/>
        </manifest></package>""")
        self.assertEqual(leer_portada_epub(path), IMAGE)

    def test_epub2_cover_metadata(self):
        path = self.build_epub("""<package><metadata>
        <meta name="cover" content="front"/></metadata><manifest>
        <item id="front" href="images/front.png"/>
        </manifest></package>""")
        self.assertEqual(leer_portada_epub(path), IMAGE)

    def test_no_cover(self):
        path = self.build_epub("<package><manifest/></package>")
        self.assertIsNone(leer_portada_epub(path))

    def test_invalid_archive(self):
        path = self.root / "broken.epub"
        path.write_text("not a ZIP file")
        self.assertIsNone(leer_portada_epub(path))


if __name__ == "__main__":
    unittest.main()
