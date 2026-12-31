#!/usr/bin/env python3
"""Read-only Baidu poem lookup; fail closed if the site doesn't expose paired pinyin."""
import argparse
import json
import re
from urllib.parse import urlencode, urlsplit, parse_qs
from urllib.request import Request, urlopen
from urllib.error import URLError
from html.parser import HTMLParser
import sys


class ScriptParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.inside = False
        self.buffer = []
        self.scripts = []
        self.in_poem = False
        self.poem_data = []

    def handle_starttag(self, tag, attrs):
        if tag == 'textarea' and dict(attrs).get('id') == 'j_poem-body-content-value':
            self.in_poem = True
        if tag == 'script':
            self.inside = True
            self.buffer = []

    def handle_data(self, value):
        if self.in_poem:
            self.poem_data.append(value)
        if self.inside:
            self.buffer.append(value)

    def handle_endtag(self, tag):
        if tag == 'textarea':
            self.in_poem = False
        if tag == 'script' and self.inside:
            self.scripts.append(''.join(self.buffer))
            self.inside = False


def extract_structured(page, title):
    parser = ScriptParser()
    parser.feed(page)
    candidates = []
    for script in parser.scripts + ([''.join(parser.poem_data)] if parser.poem_data else []):
        try:
            payload = json.loads(script)
        except (ValueError, TypeError):
            continue
        if not isinstance(payload, dict) or not isinstance(payload.get('ret_array'), list):
            continue
        for entry in payload['ret_array']:
            if not isinstance(entry, dict):
                continue
            name = entry.get('display_name', [])
            if not isinstance(name, list) or not name or name[0] != title:
                continue
            raw_lines = entry.get('poemlines')
            authors = entry.get('literature_author')
            if not isinstance(raw_lines, list) or not raw_lines or not isinstance(authors, list) or len(authors) != 1 or not isinstance(authors[0], dict):
                continue
            author_names = authors[0].get('display_name', [])
            if not isinstance(author_names, list) or not author_names or not isinstance(author_names[0], str):
                continue
            pairs = []
            valid = True
            for line in raw_lines:
                if not isinstance(line, dict):
                    valid = False
                    break
                text, pinyin, punc = line.get('name'), line.get('pinyin'), line.get('punc', '')
                if not isinstance(text, str) or not isinstance(pinyin, str) or not isinstance(punc, str):
                    valid = False
                    break
                chars = re.findall(r'[\u3400-\u4dbf\u4e00-\u9fff]', text)
                readings = pinyin.split()
                if not chars or len(chars) != len(readings):
                    valid = False
                    break
                pairs.append({'text': text + punc.replace('\\n', ''), 'pinyin': readings})
            if valid:
                candidates.append({'title': title, 'author': author_names[0], 'lines': pairs})
    return candidates[0] if len(candidates) == 1 else None


def fetch_detail(title, url, timeout=15):
    parsed = urlsplit(url)
    pid = parse_qs(parsed.query).get('pid', [])
    if parsed.scheme != 'https' or parsed.hostname != 'hanyu.baidu.com' or parsed.username or parsed.password or parsed.path != '/shici/detail' or len(pid) != 1 or not re.fullmatch(r'[0-9a-f]{32}', pid[0]):
        raise ValueError('详情链接必须为百度汉语的有效诗词详情 HTTPS 地址')
    request = Request(url, headers={'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'zh-CN,zh;q=0.9'})
    try:
        with urlopen(request, timeout=timeout) as response:
            final = urlsplit(response.geturl())
            if final.scheme != 'https' or final.hostname != 'hanyu.baidu.com':
                return {'status': 'unavailable', 'query': title, 'reason': '详情页重定向到其他域名，已停止。'}
            page = response.read(2_000_000).decode('utf-8', 'replace')
    except (URLError, TimeoutError, OSError):
        return {'status': 'unavailable', 'query': title, 'reason': '百度汉语详情页无法读取。'}
    parser = ScriptParser()
    parser.feed(page)
    try:
        data = json.loads(''.join(parser.poem_data))
    except (ValueError, TypeError):
        return {'status': 'needs_page_review', 'query': title, 'url': url, 'reason': '详情页没有可解析的诗词正文数据。'}
    entries = data.get('ret_array', []) if isinstance(data, dict) else []
    matches = [item for item in entries if isinstance(item, dict) and item.get('display_name') == [title]]
    if len(matches) != 1:
        return {'status': 'needs_page_review', 'query': title, 'url': url, 'reason': '详情诗名不匹配或存在歧义。'}
    item = matches[0]
    authors = item.get('literature_author', [])
    if not isinstance(authors, list) or len(authors) != 1 or not isinstance(authors[0], dict):
        return {'status': 'needs_page_review', 'query': title, 'url': url, 'reason': '详情作者未能唯一确定。'}
    author = authors[0].get('display_name', [])
    lines = item.get('poemlines', [])
    if not isinstance(author, list) or len(author) != 1 or not isinstance(author[0], str) or not isinstance(lines, list) or not lines:
        return {'status': 'needs_page_review', 'query': title, 'url': url, 'reason': '详情缺少可核实的正文或作者。'}
    if any(not isinstance(line, dict) or not isinstance(line.get('name'), str) or not isinstance(line.get('pinyin'), str) or not isinstance(line.get('punc', ''), str) for line in lines):
        return {'status': 'needs_page_review', 'query': title, 'url': url, 'reason': '详情正文格式不完整。'}
    poem = ''.join(line['name'] + line.get('punc', '').replace('\\n', '\n') for line in lines)
    complete = extract_structured(page, title)
    if complete:
        return {'status': 'candidate', 'query': title, 'url': url, 'poem': complete, 'verification': 'unverified'}
    related = []
    for candidate in data.get('related_poems', []):
        if isinstance(candidate, dict) and candidate.get('name') == title and candidate.get('author') == author[0] and re.fullmatch(r'[0-9a-f]{32}', str(candidate.get('sid', ''))):
            related.append('https://hanyu.baidu.com/shici/detail?pid=' + candidate['sid'])
    return {'status': 'partial', 'query': title, 'url': url, 'author': author[0], 'text': poem, 'related_same_title_author': related,
            'pinyin': None, 'verification': 'unverified',
            'reason': '详情页返回的拼音字段不完整或为空，必须使用可读注音来源核对，不得自动标记通过。'}


def lookup(title, timeout=15):
    if not isinstance(title, str) or not title.strip() or len(title) > 100:
        raise ValueError('请提供不超过 100 字的古诗名称')
    name = title.strip().strip('《》')
    url = 'https://www.baidu.com/s?' + urlencode({'wd': name, 'ie': 'utf-8'})
    request = Request(url, headers={'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'zh-CN,zh;q=0.9'})
    try:
        with urlopen(request, timeout=timeout) as response:
            page = response.read(2_000_000).decode('utf-8', 'replace')
    except (URLError, TimeoutError, OSError):
        return {'status': 'unavailable', 'query': name, 'url': url, 'reason': '无法读取百度搜索页面；请用可访问的页面或权威来源核对，不得编造拼音。'}
    # Only accept one exact title with paired syllables from structured data.
    candidate = extract_structured(page, name)
    if candidate:
        return {'status': 'candidate', 'query': name, 'url': url, 'poem': candidate, 'verification': 'unverified', 'reason': '候选须与教材或权威来源逐字核对后使用。'}
    return {'status': 'needs_page_review', 'query': name, 'url': url,
            'reason': '搜索页面需在可访问的浏览器中打开百度教育古诗卡片并点拼音；仅静态响应不能可靠定位和核验整首诗。',
            'page_contains_query': name in page}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('title')
    parser.add_argument('--detail-url', help='已确认的百度汉语诗词详情链接')
    args = parser.parse_args()
    result = fetch_detail(args.title.strip().strip('《》'), args.detail_url) if args.detail_url else lookup(args.title)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if result['status'] == 'candidate' else 1

if __name__ == '__main__':
    try:
        sys.exit(main())
    except ValueError as error:
        print(str(error), file=sys.stderr)
        sys.exit(2)
