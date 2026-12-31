#!/usr/bin/env python3
"""List and prepare reference-based handwriting for poem glyphs."""
import argparse
import json
from pathlib import Path
import sys
from common import read_json, validate_poem, validate_poem_review, han

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / 'assets/lettering'


def styles():
    data = read_json(ASSETS / 'profiles.json')
    return {item['id']: item for item in data['styles'] if item['id'] in {f'F{i}' for i in range(41, 51)}}


def plan(job, style_id):
    root = Path(job).resolve()
    poem = read_json(root / 'poem.json')
    validate_poem(poem)
    validate_poem_review(root)
    item = styles().get(style_id)
    if not item:
        raise ValueError('样式只支持 F41–F50')
    characters = list(dict.fromkeys(han(poem['title'] + ''.join(line['text'] for line in poem['lines']))))
    references = [str(ASSETS / f'{style_id}-master.jpg'), str(ASSETS / f'{style_id}-anchor.png')]
    prompt = ('使用两张参考图作为手写字形参考，保留风格而不复制旧字。'
              '每次只生成指定的一个汉字，准确完整，无任何额外文字或装饰，透明背景。'
              '字形清楚可辨，笔画不能缺失，周边留透明边距；统一深褐色，供程序按字合成。\n'
              + f"样式 {item['id']} {item['name']}。\n"
              + '风格：' + '；'.join(item['rules']) + '\n'
              + '避免：' + '；'.join(item['avoid']))
    return {'style': style_id, 'name': item['name'], 'characters': characters, 'reference_images': references,
            'prompt': prompt, 'character_hints': {c: item.get('character_hints', {}).get(c) for c in characters if item.get('character_hints', {}).get(c)},
            'note': '每个字需生成为透明 PNG 并逐字目视核对；图像生成不会自动保证正确。'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='command', required=True)
    sub.add_parser('list')
    sub.add_parser('preview')
    p = sub.add_parser('plan')
    p.add_argument('job')
    p.add_argument('--style', required=True, choices=[f'F{i}' for i in range(41, 51)])
    args = parser.parse_args()
    if args.command == 'preview':
        result = {'preview': str(ASSETS / 'style-preview.jpg'), 'choices': ['default'] + list(styles())}
    elif args.command == 'list':
        result = [{'id': i['id'], 'name': i['name']} for i in styles().values()]
    else:
        result = plan(args.job, args.style)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    try:
        main()
    except (ValueError, OSError, KeyError) as error:
        print(f'未完成：{error}', file=sys.stderr)
        sys.exit(1)
