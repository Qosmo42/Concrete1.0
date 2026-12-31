"""Build and search an offline title index over preserved poem JSON snapshots."""
import argparse
from contextlib import closing
import hashlib
import json
import os
import random
from pathlib import Path
import sqlite3
import subprocess
import tempfile
import unicodedata
from common import han, signature, write_json
from setup import ensure_pinyin


ROOT = Path(__file__).resolve().parents[1]
BUNDLED_LIBRARY = ROOT / 'dependencies/gushi_k12'
DEFAULT_DB = ROOT / 'work/poem-library/library.sqlite3'
POEM_FILES = ('poems.json', 'poems_highschool.json')


DYNASTY_LABELS = {
    '汉代': '汉', '隋代': '隋', '唐代': '唐', '宋代': '宋',
    '元代': '元', '明代': '明', '清代': '清', '金朝': '金',
}


def dynasty_label(value):
    return DYNASTY_LABELS.get(value, value) if isinstance(value, str) else value


def title_key(value):
    return ''.join(
        char.casefold() for char in unicodedata.normalize('NFKC', value)
        if not char.isspace() and not unicodedata.category(char).startswith('P')
    )


def build_library(source_dir, db_path, *, create_only=False):
    source_dir, db_path = Path(source_dir), Path(db_path)
    manifest_path = source_dir / 'manifest.json'
    if not manifest_path.is_file():
        # A checkout's src/data contains only the upstream files.
        manifest_path = BUNDLED_LIBRARY / 'manifest.json'
    manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
    if not all((source_dir / name).is_file() for name in POEM_FILES):
        raise ValueError('缺少诗库正文文件，请按 README 使用 build 指定已获授权的快照目录')
    source_files = {item['name']: item for item in manifest['files']}
    edits = {}
    if db_path.is_file():
        with closing(sqlite3.connect(db_path)) as previous:
            stored = previous.execute("SELECT value FROM metadata WHERE key='local_edits'").fetchone()
            edits = json.loads(stored[0]) if stored else {}
    records, issues = [], []
    for filename in POEM_FILES:
        data = (source_dir / filename).read_bytes()
        if hashlib.sha256(data).hexdigest() != source_files[filename]['sha256']:
            raise ValueError(f'{filename} 与下载时的哈希不符，未修改现有索引')
        poems = json.loads(data)
        if not isinstance(poems, list):
            raise ValueError(f'{filename} 必须为诗词数组')
        for index, poem in enumerate(poems):
            identifier = f'{filename}:{index}'
            if identifier in edits:
                if signature(poem) != edits[identifier]['base_sha256']:
                    raise ValueError(f'{identifier} 上游数据已变化，请迁移本地修正后再重建；原索引保留')
                poem = edits[identifier]['record']
            if not isinstance(poem, dict) or not all(
                isinstance(poem.get(key), str) and poem[key].strip()
                for key in ('title', 'author')
            ):
                raise ValueError(f'{filename}[{index}] 缺少标题或作者')
            content = poem.get('content')
            if not isinstance(content, list) or not all(isinstance(line, str) for line in content) or not any(line.strip() for line in content):
                raise ValueError(f'{filename}[{index}] 正文必须为含有效文本的字符串数组')
            grade, term = poem.get('grade'), poem.get('term')
            if grade is not None and (type(grade) is not int or not 0 <= grade <= 12):
                issues.append({'file': filename, 'index': index, 'field': 'grade'})
                grade = None
            if term is not None and (type(term) is not int or term not in (0, 1, 2)):
                issues.append({'file': filename, 'index': index, 'field': 'term'})
                term = None
            records.append((
                identifier, filename, index, poem['title'],
                title_key(poem['title']), poem['author'], title_key(poem['author']),
                grade, term, dynasty_label(poem.get('dynasty')), json.dumps(poem, ensure_ascii=False),
            ))
    db_path.parent.mkdir(parents=True, exist_ok=True)
    handle, temporary = tempfile.mkstemp(prefix='.poem-library-', suffix='.sqlite3', dir=db_path.parent)
    os.close(handle)
    try:
        with closing(sqlite3.connect(temporary)) as connection, connection:
            connection.executescript('''
                CREATE TABLE metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
                CREATE TABLE poems (
                    id TEXT PRIMARY KEY, source_file TEXT NOT NULL,
                    source_index INTEGER NOT NULL, title TEXT NOT NULL,
                    title_key TEXT NOT NULL, author TEXT NOT NULL,
                    author_key TEXT NOT NULL, grade INTEGER, term INTEGER, dynasty TEXT,
                    raw_json TEXT NOT NULL
                );
                CREATE INDEX poems_title ON poems(title_key);
                CREATE INDEX poems_author ON poems(author_key);
            ''')
            connection.executemany('INSERT INTO poems VALUES (?,?,?,?,?,?,?,?,?,?,?)', records)
            if set(edits) - {row[0] for row in records}:
                raise ValueError('上游缺少已修正的记录，原索引保留')
            for key, value in {'manifest': manifest, 'issues': issues, 'local_edits': edits}.items():
                connection.execute('INSERT INTO metadata VALUES (?,?)', (key, json.dumps(value, ensure_ascii=False)))
            counts = dict(connection.execute('SELECT source_file, count(*) FROM poems GROUP BY source_file'))
            distinct = connection.execute('SELECT count(*) FROM (SELECT title_key, author_key FROM poems GROUP BY title_key, author_key)').fetchone()[0]
        if create_only:
            # Another first lookup may already have published an editable index.
            try:
                os.link(temporary, db_path)
            except FileExistsError:
                if not db_path.is_file():
                    raise
        else:
            os.replace(temporary, db_path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)
    return {'database': str(db_path), 'records': len(records), 'distinct_title_author': distinct,
            'sources': counts, 'invalid_metadata': len(issues), 'verification': 'unverified'}


def library_path(db_path):
    path = Path(db_path).resolve()
    if not path.exists() and path == DEFAULT_DB.resolve() and any((BUNDLED_LIBRARY/name).exists() for name in POEM_FILES):
        build_library(BUNDLED_LIBRARY, path, create_only=True)
    return path


def search_library(query, db_path=DEFAULT_DB, author=None, limit=10, full=False):
    key = title_key(query)
    if not key:
        raise ValueError('请输入有效诗词标题')
    if not 1 <= limit <= 100:
        raise ValueError('limit 必须在 1～100 之间')
    path = library_path(db_path)
    if not path.is_file():
        raise ValueError('本地索引不存在，请按 README 使用 build 指定已获授权的快照目录')
    connection = sqlite3.connect(path.as_uri() + '?mode=ro', uri=True)
    connection.row_factory = sqlite3.Row
    try:
        manifest = json.loads(connection.execute("SELECT value FROM metadata WHERE key='manifest'").fetchone()[0])
        stored = connection.execute("SELECT value FROM metadata WHERE key='local_edits'").fetchone()
        edits = json.loads(stored[0]) if stored else {}
        source_files = {item['name']: item for item in manifest['files']}
        params = [key]
        where = 'instr(title_key, ?) > 0'
        if author:
            where += ' AND author_key = ?'
            params.append(title_key(author))
        total = connection.execute('SELECT count(*) FROM poems WHERE ' + where, params).fetchone()[0]
        rows = connection.execute(
            'SELECT * FROM poems WHERE ' + where +
            ' ORDER BY (title_key = ?) DESC, length(title_key), title, author, source_file LIMIT ?',
            [*params, key, limit],
        ).fetchall()
        results = []
        for row in rows:
            original = json.loads(row['raw_json'])
            result = {
                'id': row['id'], 'title': row['title'], 'author': row['author'],
                'dynasty': row['dynasty'] if 'dynasty' in row.keys() else dynasty_label(original.get('dynasty')), 'content': original['content'],
                'grade': row['grade'], 'term': row['term'],
                'collection_label': original.get('collection_label'),
                'type': original.get('type'), 'pinyin': None,
                'verification': 'unverified',
                'source': {'repository': manifest['repository'], 'commit': manifest['commit'],
                           'file': row['source_file'], 'index': row['source_index'],
                           'url': source_files[row['source_file']]['url']},
            }
            if row['id'] in edits:
                result['source']['local_modified'] = True
            if original.get('pinyin_override'):
                result['pinyin_override'] = original['pinyin_override']
            if full:
                result['original'] = original
            results.append(result)
        return {'query': query, 'total': total, 'returned': len(results), 'results': results}
    finally:
        connection.close()


def annotate_results(results):
    if not results:
        return
    try:
        node = ensure_pinyin()
    except (OSError, RuntimeError, subprocess.SubprocessError) as error:
        raise ValueError(f'自动注音依赖不可用：{error}。仅检索正文可使用 --no-pinyin') from error
    payload = [{key: result.get(key) for key in ('title', 'content', 'dynasty', 'author')} for result in results]
    try:
        process = subprocess.run(
            [node, str(ROOT / 'scripts/pinyin/annotate.mjs')],
            input=json.dumps(payload, ensure_ascii=False), text=True, encoding='utf-8',
            capture_output=True, timeout=60,
        )
    except subprocess.TimeoutExpired as error:
        raise ValueError('注音超时，可缩小 --limit 或使用 --no-pinyin') from error
    if process.returncode:
        raise ValueError(f'注音失败：{process.stderr.strip()}')
    annotations = json.loads(process.stdout)
    if not isinstance(annotations, list) or len(annotations) != len(results):
        raise ValueError('注音结果数量与正文不匹配')
    for result, annotation in zip(results, annotations):
        override = result.get('pinyin_override')
        if override:
            parts = [annotation['title'], *annotation['lines']]
            replacements = [override.get('title'), *override.get('lines', [None] * len(annotation['lines']))]
            if len(parts) != len(replacements):
                raise ValueError('本地拼音修正的句数与正文不匹配')
            for part, replacement in zip(parts, replacements):
                if replacement is None:
                    continue
                if not isinstance(replacement, list) or len(replacement) != len(part['pinyin']) or not all(isinstance(s, str) and s.strip() for s in replacement):
                    raise ValueError('本地拼音修正须逐字对应正文')
                part['pinyin'] = replacement
                part['unresolved'] = []
                part['neutral_tone_positions'] = [i for i, s in enumerate(replacement) if not any(c in '\u0304\u0301\u030c\u0300' for c in unicodedata.normalize('NFD', s))]
                for item in part['polyphonic']:
                    item['selected'] = replacement[item['index']]
            annotation['status'] = 'partial' if any(part['unresolved'] for part in parts + annotation['signature']) else 'candidate'
            annotation['corrections'].append({'type': 'local_library', 'id': result.get('id', 'external')})
        result['pinyin'] = annotation


def correct_record(identifier, patch, db_path=DEFAULT_DB):
    if not isinstance(patch, dict) or not patch:
        raise ValueError('修正文件须为包含待改字段的 JSON 对象')
    connection = sqlite3.connect(library_path(db_path).as_uri() + '?mode=rw', uri=True)
    try:
        with connection:
            row = connection.execute('SELECT raw_json FROM poems WHERE id=?', (identifier,)).fetchone()
            if not row:
                raise ValueError('未找到指定记录 ID')
            original = json.loads(row[0])
            record = {**original, **patch}
            if not all(isinstance(record.get(k), str) and record[k].strip() for k in ('title', 'author')):
                raise ValueError('标题和作者不能为空')
            content = record.get('content')
            if not isinstance(content, list) or not all(isinstance(s, str) for s in content) or not any(s.strip() for s in content):
                raise ValueError('正文须为含有效文本的字符串数组')
            if 'pinyin_override' in record and record['pinyin_override']:
                override = record['pinyin_override']
                if not isinstance(override, dict):
                    raise ValueError('pinyin_override 须为对象')
                texts = [record['title'], *content]
                replacements = [override.get('title'), *override.get('lines', [None] * len(content))]
                if len(replacements) != len(texts) or any(values is not None and (not isinstance(values, list) or len(values) != len(han(text)) or not all(isinstance(s, str) and s.strip() for s in values)) for text, values in zip(texts, replacements)):
                    raise ValueError('拼音修正必须与标题和正文逐字对应；改正文时同步修正拼音或清空 pinyin_override')
            stored = connection.execute("SELECT value FROM metadata WHERE key='local_edits'").fetchone()
            edits = json.loads(stored[0]) if stored else {}
            edits[identifier] = {'base_sha256': edits.get(identifier, {}).get('base_sha256', signature(original)), 'record': record}
            grade, term = record.get('grade'), record.get('term')
            grade = grade if type(grade) is int and 0 <= grade <= 12 else None
            term = term if type(term) is int and term in (0, 1, 2) else None
            fields = {
                'title': record['title'], 'title_key': title_key(record['title']),
                'author': record['author'], 'author_key': title_key(record['author']),
                'grade': grade, 'term': term, 'raw_json': json.dumps(record, ensure_ascii=False),
            }
            if any(column[1] == 'dynasty' for column in connection.execute('PRAGMA table_info(poems)')):
                fields['dynasty'] = dynasty_label(record.get('dynasty'))
            assignments = ','.join(f'{name}=?' for name in fields)
            connection.execute(f'UPDATE poems SET {assignments} WHERE id=?', (*fields.values(), identifier))
            connection.execute('INSERT OR REPLACE INTO metadata VALUES (?,?)', ('local_edits', json.dumps(edits, ensure_ascii=False)))
        return {'status': 'updated', 'id': identifier, 'fields': list(patch), 'preserved_on_rebuild': True}
    finally:
        connection.close()


def prepare_record(record, job, with_pinyin=True, source_type='local_library'):
    job = Path(job)
    if job.exists() and any(job.iterdir()):
        raise ValueError('任务目录非空，请使用新的任务目录，已有成果未改动')
    record = json.loads(json.dumps(record, ensure_ascii=False))
    if 'dynasty' in record:
        record['dynasty'] = dynasty_label(record['dynasty'])
    if with_pinyin:
        annotate_results([record])
    original = record.get('original', record)
    source = record['source']
    locator = source.get('url') or source.get('locator')
    citation = source.get('citation') or f"{source.get('repository', '')} {source.get('file', '')} #{source.get('index', '')}"
    if not locator or not citation.strip():
        raise ValueError('缺少正文来源名称或定位')
    poem = {'title': record['title'], 'author': record['author'], 'dynasty': record.get('dynasty', ''),
            'validation_mode': 'source', 'show_pinyin': with_pinyin,
            'source': {**source, 'type': source_type, 'citation': citation, 'locator': locator, 'verified': False},
            'lines': [], 'meaning': original.get('translation') if isinstance(original.get('translation'), str) else ''}
    annotation = record.get('pinyin') if with_pinyin else None
    if annotation:
        if annotation['signature']:
            poem['author_pinyin'] = [syllable for part in annotation['signature'] for syllable in part['pinyin']]
        poem['title_pinyin'] = annotation['title']['pinyin']
        poem['title_neutral_tone_positions'] = annotation['title']['neutral_tone_positions']
        poem['pinyin_source'] = {k: annotation[k] for k in ('engine', 'version', 'options', 'status', 'corrections')}
    for index, text in enumerate(record['content']):
        if not text.strip():
            continue
        line = {'text': text}
        if annotation:
            line.update({k: annotation['lines'][index][k] for k in ('pinyin', 'neutral_tone_positions')})
        poem['lines'].append(line)
    scene = json.loads((ROOT / 'examples/scene.json').read_text())
    scene['child_cast_suggestion'] = random.choice(('男孩', '女孩', '男孩和女孩'))
    scene['layers'] = []
    job.mkdir(parents=True, exist_ok=True)
    (job / 'assets').mkdir(exist_ok=True)
    write_json(job / 'poem.json', poem)
    write_json(job / 'scene.json', scene)
    write_json(job / 'selected-source.json', record)
    return {'status': 'prepared', 'job': str(job.resolve()), 'title': poem['title'],
            'show_pinyin': with_pinyin, 'next': '补齐朝代与幼儿释义，生成 assets/background.png 后运行 poetry.py poster',
            'missing_fields': [key for key in ('dynasty', 'meaning') if not poem[key]]}


def prepare_from_library(title, job, db_path=DEFAULT_DB, author=None, identifier=None, with_pinyin=True):
    if not library_path(db_path).is_file():
        return {'status': 'needs_web_search', 'query': title, 'reason': 'local_library_unavailable'}
    found = search_library(title, db_path, author, limit=100, full=True)
    candidates = found['results']
    if identifier:
        candidates = [row for row in candidates if row['id'] == identifier]
        if not candidates:
            raise ValueError('指定 ID 不在当前标题的候选中')
    else:
        exact = [row for row in candidates if title_key(row['title']) == title_key(title)]
        candidates = exact or candidates
    if not candidates:
        return {'status': 'needs_web_search', 'query': title, 'author': author}
    versions = {(title_key(row['title']), title_key(row['author']), ''.join(''.join(row['content']).split())) for row in candidates}
    if not identifier and (len(versions) > 1 or (found['total'] > 100 and not exact)):
        return {'status': 'needs_selection', 'query': title, 'total': found['total'],
                'candidates': [{k: row[k] for k in ('id', 'title', 'author', 'content')} for row in candidates]}
    return prepare_record(candidates[0], job, with_pinyin)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    build = commands.add_parser('build', help='从内置诗库或指定的快照目录重建索引')
    build.add_argument('source_dir', type=Path, nargs='?', default=BUNDLED_LIBRARY)
    build.add_argument('--db', type=Path, default=DEFAULT_DB)
    search = commands.add_parser('search', help='精确标题优先，同时匹配部分标题')
    search.add_argument('title')
    search.add_argument('--author')
    search.add_argument('--limit', type=int, default=10)
    search.add_argument('--full', action='store_true', help='附带原始译文、注释等完整字段')
    search.add_argument('--no-pinyin', action='store_true', help='仅检索正文，不调用拼音引擎')
    search.add_argument('--db', type=Path, default=DEFAULT_DB)
    prepare = commands.add_parser('prepare', help='本地优先建立图片任务，未命中时通知 Agent 联网')
    prepare.add_argument('title')
    prepare.add_argument('job', type=Path)
    prepare.add_argument('--author')
    prepare.add_argument('--id', dest='identifier')
    prepare.add_argument('--no-pinyin', action='store_true')
    prepare.add_argument('--db', type=Path, default=DEFAULT_DB)
    external = commands.add_parser('prepare-file', help='用实际读取的网络或用户正文建立任务')
    external.add_argument('source_json', type=Path)
    external.add_argument('job', type=Path)
    external.add_argument('--no-pinyin', action='store_true')
    external.add_argument('--source-type', choices=['web', 'user'], default='web')
    correct = commands.add_parser('correct', help='直接修正本地库，并保留重建时使用的修订')
    correct.add_argument('identifier')
    correct.add_argument('patch_json', type=Path)
    correct.add_argument('--db', type=Path, default=DEFAULT_DB)
    args = parser.parse_args()
    try:
        if args.command == 'build':
            result = build_library(args.source_dir, args.db)
        elif args.command == 'search':
            result = search_library(args.title, args.db, args.author, args.limit, args.full)
            if not args.no_pinyin:
                annotate_results(result['results'])
        elif args.command == 'prepare':
            result = prepare_from_library(args.title, args.job, args.db, args.author, args.identifier, not args.no_pinyin)
        elif args.command == 'prepare-file':
            result = prepare_record(json.loads(args.source_json.read_text(encoding='utf-8')), args.job, not args.no_pinyin, args.source_type)
        else:
            result = correct_record(args.identifier, json.loads(args.patch_json.read_text(encoding='utf-8')), args.db)
    except (ValueError, OSError, sqlite3.Error) as error:
        parser.exit(1, f'{error}\n')
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
