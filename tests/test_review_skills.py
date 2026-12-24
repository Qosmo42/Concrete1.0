import json
from pathlib import Path
import runpy
import tempfile
import tomllib
import unittest
from unittest.mock import patch
from zipfile import ZipFile

from docx import Document

from examples.synthetic.reviews import build as examples
from scripts import check_package as checks


def contents(doc):
    return '\n'.join(p.text for p in doc._element.body.xpath('.//w:p'))


def fixture(kind):
    return tomllib.loads((examples.BASE / f'{kind}.toml').read_text(encoding='utf-8'))


class ReviewTests(unittest.TestCase):
    def setUp(self):
        scratch = checks.ROOT / '.tmp' / 'tests'
        scratch.mkdir(parents=True, exist_ok=True)
        temp = tempfile.TemporaryDirectory(dir=scratch)
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)

    def test_package(self):
        checks.check()
        for file in (checks.ROOT / 'templates').rglob('*.md'):
            self.assertIn('禁止提交填写后的文件', file.read_text(encoding='utf-8'))

    def test_review_guidance_has_no_old_case_or_placeholders(self):
        skills = checks.ROOT / '.agents/skills'
        excluded = {
            'course-notes/references/docx-layout.md': ('复盘模块接入后',),
            'writing-revision/references/task2.md': ('当前免费供水作文', 'poor countries'),
            'listening-review/references/review-contract.md': ('约 30—32',),
            'speaking-review/SKILL.md': ('用户指定、题目清单',),
            'speaking-review/references/live-mock.md': ('25—30 秒仅为个人训练目标',),
        }
        for file, phrases in excluded.items():
            text = (skills / f'ielts-{file}').read_text(encoding='utf-8')
            for phrase in phrases:
                with self.subTest(file=file, phrase=phrase):
                    self.assertNotIn(phrase, text)
        writing = (skills / 'ielts-writing-revision/SKILL.md').read_text(encoding='utf-8')
        self.assertNotRegex(writing, r'\bA-\d+\b')
        self.assertIn('文末附：平台分数与建议审计摘要', writing)
        self.assertIn('明确视觉分隔', writing)
        layout = (skills / 'ielts-course-notes/references/docx-layout.md').read_text(encoding='utf-8')
        self.assertIn('## 板块分隔与条目容器', layout)
        for skill in ('ielts-speaking-review/SKILL.md', 'ielts-reading-review/SKILL.md', 'ielts-listening-review/SKILL.md'):
            text = (skills / skill).read_text(encoding='utf-8')
            with self.subTest(skill=skill):
                self.assertRegex(text, r'视觉分隔|逐条分块')

    def test_writing_references_link_to_specific_course_notes(self):
        refs = checks.ROOT / '.agents/skills/ielts-writing-revision/references'
        notes = checks.ROOT / 'notes/写作_2025版/笔记'
        for module, note in [('task1.md', 'P07_小作文L6_地图题.docx'),
                             ('task2.md', 'P15_大作文L4_论述类.docx')]:
            with self.subTest(module=module):
                self.assertIn(notes / note, checks.markdown_links(refs / module, checks.ROOT))

    def test_private_and_legacy_rejected(self):
        for ref in ('PROJECT_' + 'GUIDE.md', '03_' + '训练记录', 'prep%2Fielts', '题目池' + '/README.md',
                    'W' + 'PS', '/Us' + 'ers/sample', 'C:' + '\\sample', '`笔记/example.docx`',
                    'browser-text-extraction', 'audio-transcription-workflow', '`documents`'):
            with self.subTest(ref=ref), self.assertRaises(ValueError):
                checks.check_review_text(ref, 'fixture')
        doc = Document()
        doc.core_properties.author = doc.core_properties.last_modified_by = ''
        p = doc.add_paragraph('PROJECT_')
        p.add_run('STATUS.md')
        path = self.root / 'legacy.docx'
        doc.save(path)
        with self.assertRaisesRegex(ValueError, '私有引用'):
            checks.check_docx(path, review=True)

    def test_offline_rebuild(self):
        for kind in ('reading', 'writing'):
            one, two = (self.root / f'{kind}{i}.docx' for i in (1, 2))
            with patch('socket.socket.connect', side_effect=AssertionError('network')):
                examples.build(kind, one)
                examples.build(kind, two)
            self.assertEqual(one.read_bytes(), two.read_bytes())
            self.assertEqual(checks.check_docx(one, review=True), [])
            with ZipFile(one) as new, ZipFile(examples.BASE / f'{kind}.docx') as saved:
                self.assertEqual(new.read('word/document.xml'), saved.read('word/document.xml'))
            with self.assertRaises(FileExistsError):
                examples.build(kind, one)

    def test_writing_versions(self):
        doc = Document(examples.BASE / 'writing.docx')
        cells = [c.text for table in doc.tables for row in table.rows for c in row.cells]
        value = contents(doc)
        for task, minimum in zip(fixture('writing')['task'], (150, 250), strict=True):
            self.assertIn('\n'.join(task['original']), cells)
            self.assertIn('\n'.join(task['final']), cells)
            self.assertGreaterEqual(len(' '.join(task['final']).split()), minimum)
            self.assertIn('模拟平台分数   ' + task['score'], value)
            for original, change, reason, fixed, verdict in task['audit']:
                self.assertIn(original, ' '.join(task['original']))
                self.assertIn(change + '\n' + reason, cells)
                self.assertIn(fixed + '\n' + verdict, cells)
        self.assertIn('fell by 15 to 45', value)
        self.assertIn('取消了前提', value)

    def test_missing_author(self):
        doc = Document()
        task = fixture('writing')['task'][0]
        del task['author']
        examples.writing(doc, {'task': [task]})
        self.assertIn('请先确认', contents(doc))
        self.assertNotIn('建议终稿', contents(doc))
        self.assertNotIn('平台分数', contents(doc))

    def test_reading_groups(self):
        data = fixture('reading')
        group = data['group'][-1]
        self.assertTrue(examples.compare(group))
        self.assertFalse(examples.compare(dict(group, response='A A')))
        self.assertEqual(sum(g['seconds'] for g in data['group']), 175)
        value = contents(Document(examples.BASE / 'reading.docx'))
        for number in ('1', '2', '3–4'):
            self.assertGreaterEqual(value.count(f'〔{number}〕'), 3)
        for term in ['靠猜答对', '92 秒', '〔A〕', '〔D〕', *group['options']]:
            self.assertIn(term, value)

    def test_missing_passage_and_partial_groups(self):
        data = fixture('reading')
        doc = Document()
        examples.reading(doc, {'group': data['group']})
        self.assertIn('缺原文', contents(doc))
        for g in data['group']:
            self.assertNotIn(g['reason'], contents(doc))
        doc = Document()
        examples.reading(doc, {'group': data['group'][:2], 'passage': data['passage'][:2]})
        self.assertIn('不推算', contents(doc))
        self.assertIn('proposed', contents(doc))
        self.assertNotIn('June', contents(doc))
        self.assertNotIn('175 秒', contents(doc))

    def test_speaking_audio_routes(self):
        skills = checks.ROOT / '.agents/skills'
        speaking = skills / 'ielts-speaking-review'
        main = speaking / 'SKILL.md'
        setup = checks.ROOT / 'docs/agent-setup.md'
        for path in (main, skills / '_shared/review-contract.md', setup):
            text = path.read_text(encoding='utf-8')
            with self.subTest(path=path):
                self.assertRegex(text, r'优先.*原生音频|原生音频优先')
                self.assertRegex(text, r'仅有文字.*不评发音.*不计算.*总分')
                self.assertNotIn('只有明确授权本地转写时才处理指定录音', text)
        entry = main.read_text(encoding='utf-8')
        self.assertRegex(entry, r'无需先安装.*Whisper')
        self.assertIn('[听不清]', entry)
        self.assertRegex(entry, r'可选量化.*词级时间戳')
        for path in (main, setup, speaking / 'references/assessment-and-output.md'):
            with self.subTest(path=path):
                self.assertIn(speaking / 'scripts/analyze_whisper_json.py',
                              checks.markdown_links(path, checks.ROOT))

    def test_speaking_evidence_limits(self):
        refs = checks.ROOT / '.agents/skills/ielts-speaking-review/references'
        for name in ('assessment-and-output', 'live-mock', 'benchmark-calibration'):
            text = (refs / f'{name}.md').read_text(encoding='utf-8')
            with self.subTest(name=name):
                self.assertRegex(text, r'(?:未听到原声|仅有实时文字).*不评 PR.*不计算总分')
        assessment = (refs / 'assessment-and-output.md').read_text(encoding='utf-8')
        self.assertRegex(assessment, r'完整覆盖 Part 1—3.*四项均可评')
        self.assertRegex(assessment, r'排除考官提问.*保留同轮内部停顿')
        live = (refs / 'live-mock.md').read_text(encoding='utf-8')
        self.assertRegex(live, r'无已核验逐字转写.*会话交接.*不做逐句')

    def test_whisper_segment_times_do_not_imply_word_timing(self):
        module = runpy.run_path(str(checks.ROOT / '.agents/skills/ielts-speaking-review/scripts/analyze_whisper_json.py'))
        path = self.root / 'segments.json'
        segments = [{'start': 0, 'end': 1, 'text': 'I think'},
                    {'start': 5, 'end': 7, 'text': 'it helps.'}]
        path.write_text(json.dumps({'segments': segments}), encoding='utf-8')
        result = module['summarize'](path)
        self.assertIsNone(result['speech_rate_wpm'])
        self.assertIsNone(result['articulation_proxy_wpm'])
        self.assertEqual(result['longest_pauses'], [])

    def test_whisper_json_only(self):
        module = runpy.run_path(str(checks.ROOT / '.agents/skills/ielts-speaking-review/scripts/analyze_whisper_json.py'))
        path = self.root / '模拟 输入.json'
        words = [{'start': 0, 'end': 1, 'word': 'Well'}, {'start': 2.5, 'end': 3, 'word': 'yes'}]
        path.write_text(json.dumps({'input': str(self.root / 'other.wav'),
                                    'segments': [{'text': 'Well yes', 'words': words}]}), encoding='utf-8')
        with patch.object(Path, 'is_file', side_effect=AssertionError('unexpected audio lookup')):
            result = module['summarize'](path)
        self.assertEqual(result['pause_counts']['at_least_1.0s'], 1)
        self.assertEqual(result['speech_rate_wpm'], 40)
        self.assertEqual(result['discourse_marker_counts'], {'well': 1})
        self.assertNotIn('other.wav', str(result))
        self.assertNotIn('score', result)
        path.write_text('{}', encoding='utf-8')
        self.assertIsNone(module['summarize'](path)['speech_rate_wpm'])
