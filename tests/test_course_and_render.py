from pathlib import Path
import shutil
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from zipfile import ZipFile

from docx import Document
from PIL import Image
from pypdf import PdfWriter

from scripts import check_package as checks
from scripts import render_docx_cached as renderer


class Workspace(unittest.TestCase):
    def setUp(self):
        scratch = checks.ROOT / '.tmp' / 'tests'
        scratch.mkdir(parents=True, exist_ok=True)
        temp = TemporaryDirectory(dir=scratch, prefix='隔离 test ')
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.source = self.root / '文档 有空格.docx'
        doc = Document()
        doc.core_properties.author = doc.core_properties.last_modified_by = ''
        doc.add_paragraph('练习')
        doc.save(self.source)


class RenderTests(Workspace):
    def setUp(self):
        super().setUp()
        clean = patch.dict(renderer.os.environ, {'IELTS_RENDERER_VERSION': '', 'IELTS_RENDERER_COMMAND': '',
                                                 'IELTS_CACHE_DIR': '', 'FONTCONFIG_FILE': ''})
        clean.start()
        self.addCleanup(clean.stop)
        self.config = self.root / 'local.toml'
        self.font = self.root / 'fonts.conf'
        self.font.write_text('v1')
        self.config.write_text("""[paths]
workspace_dir='workspace'
[renderer]
profile='command'
version='v1'
font_config='fonts.conf'
""", encoding='utf-8')
        fake = patch.object(renderer, 'convert', side_effect=self.convert)
        self.calls = fake.start()
        self.addCleanup(fake.stop)

    def convert(self, snapshot, output, profile):
        self.assertFalse(output.exists())
        self.assertEqual(snapshot.read_bytes(), self.source.read_bytes())
        output.mkdir()
        pdf = PdfWriter()
        pdf.add_blank_page(50, 50)
        pdf.write(str(output / 'result.pdf'))
        Image.new('RGB', (50, 50)).save(output / 'page-1.png')

    def render(self, exe=sys.executable):
        return renderer.render(self.source, self.config, [exe, '{input}', '{output_dir}'])

    def test_hit_and_source_change(self):
        first = self.render()
        self.assertEqual(first['status'], 'miss')
        self.assertEqual(self.render()['status'], 'hit')
        doc = Document(self.source)
        doc.add_paragraph('第二版')
        doc.save(self.source)
        self.assertNotEqual(first['directory'], self.render()['directory'])
        self.assertEqual(self.calls.call_count, 2)

    def test_profile_change(self):
        self.render()
        self.font.write_text('v2')
        self.assertEqual(self.render()['status'], 'miss')
        renderer.os.environ['IELTS_RENDERER_VERSION'] = 'v2'
        self.assertEqual(self.render()['status'], 'miss')

    def test_corruption_is_quarantined(self):
        entry = Path(self.render()['directory'])
        (entry / 'rendered/page-1.png').write_bytes(b'broken')
        self.assertEqual(self.render()['status'], 'miss')
        backups = list(entry.parent.glob('quarantine-*'))
        self.assertEqual(len(backups), 1)
        self.assertEqual((backups[0] / 'rendered/page-1.png').read_bytes(), b'broken')
        self.assertEqual(self.render()['status'], 'hit')

    def test_gap_and_page_count(self):
        output = Path(self.render()['directory']) / 'rendered'
        (output / 'page-1.png').rename(output / 'page-2.png')
        with self.assertRaisesRegex(ValueError, '连续'):
            renderer.inspect_output(output)
        shutil.copyfile(output / 'page-2.png', output / 'page-1.png')
        with self.assertRaisesRegex(ValueError, '页数'):
            renderer.inspect_output(output)

    def test_missing_renderer(self):
        with self.assertRaisesRegex(ValueError, '找不到渲染器'):
            self.render(str(self.root / 'missing'))
        self.calls.assert_not_called()

    def test_custom_arguments(self):
        command = [sys.executable, 'adapter.py', '{input}', '{output_dir}']
        _, profile = renderer.settings(self.config, command)
        output = self.root / 'rendered'
        with patch.object(renderer.subprocess, 'run') as run:

            self.convert_real(self.source, output, profile)
            self.assertEqual(run.call_args.args[0][-2:], [str(self.source), str(output)])
            self.assertFalse(output.exists())

    convert_real = staticmethod(renderer.convert)


class PackageTests(Workspace):
    def test_clean_and_creator(self):
        self.assertEqual(checks.check_docx(self.source), [])
        doc = Document(self.source)
        doc.core_properties.author = 'synthetic'
        doc.save(self.source)
        with self.assertRaisesRegex(ValueError, '作者'):
            checks.check_docx(self.source)

    def test_split_path(self):
        for a, b in [('item.js', 'on'), ('prep/', 'ielts/'), ('Z:', '\\demo')]:
            with self.subTest(a=a):
                doc = Document(self.source)
                p = doc.add_paragraph()
                p.add_run(a)
                p.add_run(b).bold = True
                example = self.root / 'split.docx'
                doc.save(example)
                with self.assertRaisesRegex(ValueError, '私有引用'):
                    checks.check_docx(example)

    def test_embedded_parts(self):
        for name in ['word/embeddings/data.bin', 'word/comments.xml', 'word/vbaProject.bin']:
            target = self.root / Path(name).name
            shutil.copyfile(self.source, target)
            with ZipFile(target, 'a') as package:
                package.writestr(name, b'example')
            with self.assertRaisesRegex(ValueError, '批注或嵌入'):
                checks.check_docx(target)

    def test_hidden_revision_external(self):
        for xml in ['<vanish/>', '<ins/>', '<del/>', '<Relationship TargetMode="External" Target="https://example.org"/>']:
            with self.subTest(xml=xml), self.assertRaises(ValueError):
                checks.check_part('word/document.xml', checks.ET.fromstring(xml), set())

    def test_links(self):
        file = self.root / 'test.md'
        file.write_text('[read](文档%20有空格.docx)', encoding='utf-8')
        self.assertEqual(checks.markdown_links(file, self.root), {self.source})
        for link in ['absent.md', '../']:
            file.write_text(f'[bad]({link})', encoding='utf-8')
            with self.assertRaisesRegex(ValueError, '无效'):
                checks.markdown_links(file, self.root)

    def test_incomplete_skill(self):
        with self.assertRaisesRegex(ValueError, 'Skill 文件'):
            checks.check_skill(self.root)
