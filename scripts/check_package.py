"""Check the local course and review distribution without reading workspaces or invoking a renderer."""
from collections import Counter
from io import BytesIO
from pathlib import Path
import posixpath
import re
import sys
from urllib.parse import unquote, urlsplit
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from docx import Document
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
COURSE = Path('.agents/skills/ielts-course-notes')
SUBJECTS = {'听力_2025剑20版': 7, '口语_2023版': 9, '阅读_2024剑18版': 9, '写作_2025版': 13}
MODULES = {'color-system', 'docx-layout', 'listening', 'reading', 'speaking', 'writing'}
REQUIRED = {'[Content_Types].xml', '_rels/.rels', 'word/document.xml',
            'word/_rels/document.xml.rels', 'word/styles.xml', 'docProps/core.xml'}
PRIVATE_PATH = re.compile(r'(?i)(?:[a-z]:[\\/](?!/)|file:/|/(?:users|home|volumes)/|'
                     r'(?:private|prep)[\\/]ielts|\.private[\\/])')
PRIVATE = re.compile(PRIVATE_PATH.pattern + r'|\.json')
UNSAFE = {'ins', 'del', 'moveFrom', 'moveTo', 'delText', 'commentRangeStart', 'commentReference',
          'moveFromRangeStart', 'moveToRangeStart', 'object', 'OLEObject', 'altChunk', 'subDoc',
          'cellIns', 'cellDel', 'cellMerge', 'numberingChange'}
LINK = re.compile(r'\[[^\]\n]*\]\(([^)\n]+)\)')


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def check_part(part, root, names, review=False):
    local = lambda tag: tag.rsplit('}', 1)[-1]
    if part.startswith('customXml/') and re.fullmatch(r'customXml/item\d+\.xml', part):
        require(root.tag == '{http://schemas.openxmlformats.org/officeDocument/2006/bibliography}Sources'
                and not len(root) and not (root.text or '').strip(), '未知或非空 custom XML')
    for node in root.iter():
        tag = local(node.tag)
        if tag == 'Relationship':
            target = unquote(node.get('Target', '')).replace('\\', '/')
            require(node.get('TargetMode', 'Internal') == 'Internal' and not urlsplit(target).scheme
                    and not target.startswith('//'), '外部关系')
            base = posixpath.dirname(posixpath.dirname(part))
            dest = posixpath.normpath(posixpath.join(base, target)).lstrip('/')
            require(dest in names, f'关系缺失 {dest}')
            require(node.get('Type', '').split('/')[-1] not in {'oleObject', 'package', 'attachedTemplate'}, '嵌入对象')
        if tag in {'creator', 'lastModifiedBy', 'Manager', 'Company'}:
            require(not (node.text or '').strip(), f'{part} 作者或机构字段 {tag}')
        if tag in {'vanish', 'webHidden', 'specVanish', 'trackRevisions'}:
            value = next((v for k, v in node.attrib.items() if local(k) == 'val'), 'true')
            require(value.lower() in ('0', 'false', 'off'), f'{part} 隐藏或修订 {tag}')
        require(tag not in UNSAFE and not tag.endswith('PrChange'), f'{part} 批注、修订或对象 {tag}')
        values = [node.text or '', *node.attrib.values()]
        if tag == 'p':  # A private reference can span several differently styled runs.
            values.append(''.join(node.itertext()))
        require(not any(PRIVATE.search(unquote(v)) or (review and LEGACY.search(unquote(v)))
                        for v in values), f'{part} 私有引用')


def check_docx(path, review=False):
    media = []
    with ZipFile(path) as package:
        names = set(package.namelist())
        require(len(names) == len(package.infolist()) and not package.testzip(), '重复成员或 CRC 错误')
        require(REQUIRED <= names, f'缺少必要成员 {REQUIRED - names}')
        for part in sorted(names):
            lower = part.lower()
            require(not PRIVATE.search(part) and not part.startswith('/') and '..' not in part.split('/'), '成员路径异常')
            require(not lower.startswith(('word/comments', 'word/people', 'word/embeddings/', 'word/activex/'))
                    and not lower.endswith(('.bin', '.vba')), f'批注或嵌入对象 {part}')
            if lower.endswith(('.xml', '.rels')):
                check_part(part, ET.fromstring(package.read(part)), names, review)
            elif lower.startswith('word/media/') and not part.endswith('/'):
                with Image.open(BytesIO(package.read(part))) as image:
                    require(image.format in {'PNG', 'JPEG'}, '未知媒体类型')
                    image.verify()
                media.append(part)
    Document(path)
    return media


def markdown_links(file, root):
    links = set()
    source = file.read_text(encoding='utf-8')
    for raw in LINK.findall(source):
        url = urlsplit(raw.strip('<>'))
        if url.scheme in ('https', 'http', 'mailto') or not url.path:
            continue
        target = (file.parent / unquote(url.path)).resolve()
        require(not url.scheme and not url.netloc and target.is_relative_to(root) and target.exists(),
                f'{file.name} 无效相对链接 {raw}')
        links.add(target)
    return links


def check_skill(root):
    course = root / COURSE
    main = course / 'SKILL.md'
    refs = {f'references/{name}.md' for name in MODULES}
    files = {p.relative_to(course).as_posix() for p in course.rglob('*') if p.is_file() and p.name != '.DS_Store'}
    require(files == refs | {'SKILL.md'}, '课程 Skill 文件不完整或有额外文件')
    content = main.read_text(encoding='utf-8')
    require(content.startswith('---\nname: ielts-course-notes\ndescription: ') and '\n---\n' in content,
            'Skill 头部无效')
    require(set(re.findall(r'`(references/[^`]+\.md)`', content)) == refs, 'Skill 分科或共用引用不完整')
    for relative in files:
        text = (course / relative).read_text(encoding='utf-8')
        require(text.strip() and not PRIVATE.search(text) and not re.search(
            r'PROJECT_(GUIDE|STATUS)|browser-text-extraction|`(?:转写|笔记)/', text), f'{relative} 缺内容或存在私有依赖')
        for ref in re.findall(r'`([\w./-]+\.(?:md|py))`', text):
            file = root / ref if ref.startswith('scripts/') else (course / relative).parent / ref
            if ref == 'SKILL.md':
                file = main
            require(file.resolve().is_relative_to(root) and file.is_file(), f'{relative} 引用缺失 {ref}')


REVIEWS = Path('examples/synthetic/reviews')
REVIEW_REFS = {
    'listening-review': ['review-contract'],
    'reading-review': ['review-contract'],
    'speaking-review': ['assessment-and-output', 'benchmark-calibration', 'color-system', 'live-mock'],
    'writing-revision': ['assessment', 'color-system', 'task1', 'task2'],
}
LEGACY = re.compile(r'(?i)PROJECT_(?:GUIDE|STATUS)|03_训练记录|题目池[/\\]|\bwps\b|Known Folder|'
                    r'`(?:转写|笔记)[/\\]|口语模拟_个人事实|OverseasExchange|\.maintenance[/\\]|\.tmp[/\\]|'
                    r'browser-text-extraction|audio-transcription-workflow|`documents`')


def check_review_text(text, label):
    # The optional timing script accepts JSON. Keep the stricter DOCX policy unchanged.
    normalized = unquote(text).replace('\\', '/')
    require(text.strip() and not LEGACY.search(normalized) and not PRIVATE_PATH.search(normalized), f'{label} 空文件或私有引用')


def check_reviews(root):
    skills = root / '.agents/skills'
    contract = skills / '_shared/review-contract.md'
    required = {contract, root / 'templates/error-log/README.md', root / 'docs/review-examples.md',
                root / REVIEWS / 'build.py'}
    folders = [contract.parent, root / 'templates', root / REVIEWS]
    for name, refs in REVIEW_REFS.items():
        folder = skills / f'ielts-{name}'
        folders.append(folder)
        required.add(root / 'templates/baseline' / (name.split('-')[0] + '.md'))
        required.update(folder / 'references' / f'{ref}.md' for ref in refs)
        if name != 'writing-revision':
            required.add(folder / 'agents/openai.yaml')
        main = folder / 'SKILL.md'
        require(main.resolve().is_relative_to(root) and main.is_file(), f'缺少 {name} 入口')
        source = main.read_text(encoding='utf-8')
        require(source.startswith(f'---\nname: ielts-{name}\ndescription: ') and '\n---\n' in source
                and contract in markdown_links(main, root), f'{name} 入口或共同契约引用异常')
    required.add(skills / 'ielts-speaking-review/scripts/analyze_whisper_json.py')
    required.update(root / REVIEWS / f'{name}.toml' for name in ('writing', 'reading'))
    for folder in folders:
        required.update(p for p in folder.rglob('*') if p.suffix in {'.md', '.yaml', '.py', '.toml'})
    for file in sorted(required):
        require(file.resolve().is_relative_to(root) and file.is_file(), f'复盘文件缺失或越界 {file.name}')
        source = file.read_text(encoding='utf-8')
        check_review_text(source, file.name)
        if file.suffix == '.md':
            markdown_links(file, root)
            for ref in re.findall(r'`([\w./-]+\.(?:md|py))`', source):
                target = (file.parent / ref).resolve()
                require(target.is_relative_to(root) and target.is_file(), f'{file.name} 引用缺失 {ref}')
    links = markdown_links(contract, root)
    for ref in ['color-system', 'docx-layout']:
        require(root / COURSE / 'references' / f'{ref}.md' in links, f'缺少 {ref} 正本')
    for ref in ['docs/agent-setup.md', 'docs/quality.md', 'docs/getting-started.md', 'scripts/render_docx_cached.py']:
        require(root / ref in links, f'共同契约缺少 {ref}')


def check(root=ROOT):
    root = root.resolve()
    notes = sorted((root / 'notes').rglob('*.docx'))
    require(Counter(p.parent.parent.name for p in notes) == SUBJECTS and
            all(p.parent.name == '笔记' and p.parent.parent.parent == root / 'notes' for p in notes), '四科目录或份数异常')
    media = {}
    errors = []
    check_reviews(root)
    reviews = [root / REVIEWS / f'{kind}.docx' for kind in ('writing', 'reading')]
    for path in notes + [root / 'examples/synthetic/reading.docx'] + reviews:
        try:
            require(not path.is_symlink() and path.resolve().is_relative_to(root), '包外文档')
            images = check_docx(path, review=path in reviews)
            if images:
                media[path.relative_to(root)] = len(images)
        except Exception as exc:
            errors.append(f'{path.name} {exc}')
    require(not errors, '\n'.join(errors))
    expected = {'写作_2025版/P07': 1, '听力_2025剑20版/P03': 1, '阅读_2024剑18版/P03': 1}
    require(len(media) == 3 and {p.parts[1] + '/' + p.name[:3]: n for p, n in media.items()} == expected,
            f'媒体清单变化，需复核 {media}')
    check_skill(root)
    pages = set(root.glob('*.md'))
    for folder in ['docs', 'notes', 'sources', 'examples', '.agents/skills', 'templates']:
        pages.update((root / folder).rglob('*.md'))
    for file in sorted(pages):
        links = markdown_links(file, root)
        if file == root / 'notes/README.md':
            require({p for p in links if p.suffix == '.docx'} == set(notes), '笔记导航未覆盖全部文档')
    require(all(root / name in pages for name in ['README.md', 'notes/README.md', 'sources/README.md',
                'THIRD_PARTY.md', 'docs/agent-setup.md', 'docs/design.md', 'docs/getting-started.md', 'docs/quality.md']), '缺少必要文档')
    print(f'通过 38 份笔记 + 3 份合成示例，3 份含 3 张图，7 项课程文件与四科复盘 Skill，{len(pages)} 份 Markdown 本地链接')


if __name__ == '__main__':
    try:
        check()
    except (OSError, ValueError) as error:
        sys.exit(f'检查未通过\n{error}')
