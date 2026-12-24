"""Render a DOCX locally. Cached images never imply human approval."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tempfile
import tomllib
import uuid

from PIL import Image
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parents[1]


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def settings(config=None, command=None, cache=None):
    location = config or os.getenv('IELTS_CONFIG')
    file = Path(location).expanduser().resolve() if location else ROOT / 'config.local.toml'
    if not location and not file.exists():
        file = ROOT / 'config.example.toml'
    data = tomllib.loads(file.read_text(encoding='utf-8'))
    paths = data.get('paths', {})
    workspace = (file.parent / Path(paths.get('workspace_dir', '../ielts-workspace')).expanduser()).resolve()
    override = cache or os.getenv('IELTS_CACHE_DIR')
    directory = Path(override).expanduser() if override else workspace / paths.get('cache_dir', 'cache')
    opts = data.get('renderer', {})
    if command is None and os.getenv('IELTS_RENDERER_COMMAND'):
        command = json.loads(os.environ['IELTS_RENDERER_COMMAND'])
    if command is not None:
        opts.update(command=command, profile='command')
    mode = opts.get('profile', 'libreoffice')
    if mode not in ('command', 'libreoffice'):
        raise ValueError('未知渲染模式')
    args = opts.get('command', ['soffice'] if mode == 'libreoffice' else [])
    if not isinstance(args, list) or not args or not all(isinstance(a, str) for a in args):
        raise ValueError('command 需要非空参数数组')
    executable = shutil.which(os.path.expanduser(args[0]))
    if not executable:
        raise ValueError(f'找不到渲染器 {args[0]}，请安装 LibreOffice 或配置 renderer.command')
    args = [str(Path(executable).absolute()), *args[1:]]
    dpi = opts.get('dpi', 160)
    if type(dpi) is not int or not 72 <= dpi <= 600:
        raise ValueError('dpi 范围为 72–600')
    files = [file.parent / Path(p).expanduser() for p in opts.get('identity_files', [])]
    version = os.getenv('IELTS_RENDERER_VERSION') or opts.get('version')
    if mode == 'libreoffice':
        version = subprocess.check_output([*args, '--version'], text=True, timeout=30).strip()
        for name in ('pdftoppm', 'pdfinfo'):
            exe = shutil.which(name)
            if not exe:
                raise ValueError(f'请安装 Poppler 并将 {name} 放入 PATH')
            files.append(Path(exe))
    elif not version or not {'{input}', '{output_dir}'}.issubset(args):
        raise ValueError('自定义渲染器需要 version、{input} 和 {output_dir} 独立参数')
    font = opts.get('font_config')
    font_path = (file.parent / Path(font).expanduser()).resolve() if font else os.getenv('FONTCONFIG_FILE')
    if font_path:
        files.append(Path(font_path))
    profile = dict(schema=1, mode=mode, command=args, version=version, dpi=dpi,
                   os=platform.platform(), fonts=opts.get('font_revision', ''),
                   files={str(p): digest(p) for p in [Path(args[0]), *files]},
                   font_config=str(font_path or ''))
    return directory.resolve(), profile


def inspect_output(folder):
    pdfs = list(folder.glob('*.pdf'))
    if len(pdfs) != 1 or pdfs[0].is_symlink():
        raise ValueError('应生成唯一的 PDF')
    count = len(PdfReader(pdfs[0]).pages)
    pages = [folder / f'page-{n}.png' for n in range(1, count + 1)]
    if not count or set(pages) != set(folder.glob('*.png')):
        raise ValueError('PDF 页数与连续 PNG 编号不一致')
    for page in pages:
        if page.is_symlink():
            raise ValueError('页面不能为符号链接')
        with Image.open(page) as image:
            if image.format != 'PNG':
                raise ValueError('页面格式错误')
            image.verify()
    return dict(page_count=count, outputs={p.name: digest(p) for p in pdfs + pages})


def convert(snapshot, output, profile):
    args = profile['command']
    env = os.environ.copy()
    if profile['font_config']:
        env['FONTCONFIG_FILE'] = profile['font_config']
    if profile['mode'] == 'command':
        substitutions = {'{input}': str(snapshot), '{output_dir}': str(output),
                         '{dpi}': str(profile['dpi'])}
        subprocess.run([substitutions.get(a, a) for a in args], env=env, check=True,
                       stdout=sys.stderr, timeout=300)
    else:
        from pdf2image import convert_from_path
        output.mkdir()
        user = (snapshot.parent / 'office').as_uri()
        subprocess.run([*args, '-env:UserInstallation=' + user, '--headless', '--convert-to',
                        'pdf', '--outdir', str(output), str(snapshot)], check=True,
                       env=env, stdout=sys.stderr, timeout=300)
        pdf = output / 'source.pdf'
        for n in range(1, len(PdfReader(pdf).pages) + 1):
            image, = convert_from_path(pdf, dpi=profile['dpi'], first_page=n, last_page=n, timeout=90)
            image.save(output / f'page-{n}.png')


def render(source, config=None, command=None, cache=None):
    source = Path(source).resolve()
    if source.suffix.lower() != '.docx' or not source.is_file():
        raise ValueError('请提供现有 DOCX')
    root, profile = settings(config, command, cache)
    identity = dict(source_sha256=digest(source), renderer=profile)
    key = hashlib.sha256(json.dumps(identity, sort_keys=True).encode()).hexdigest()
    root.mkdir(parents=True, exist_ok=True)
    target = root / key
    record = target / 'manifest.json'
    if target.is_symlink():
        raise ValueError('缓存路径不能为符号链接')
    if target.exists():
        try:
            saved = json.loads(record.read_text(encoding='utf-8'))
            valid = (saved == {**identity, **inspect_output(target / 'rendered')}
                     and digest(target / 'source.docx') == identity['source_sha256'])
        except Exception:  # A malformed PDF, image, or manifest invalidates only this entry.
            valid = False
        if valid:
            return dict(status='hit', directory=str(target), pages=saved['page_count'])
        target.rename(root / f'quarantine-{key}-{uuid.uuid4().hex}')
    build = Path(tempfile.mkdtemp(dir=root, prefix='.building-'))
    snapshot = build / 'source.docx'
    shutil.copyfile(source, snapshot)
    if digest(snapshot) != identity['source_sha256']:
        raise ValueError('复制期间源文件变化')
    convert(snapshot, build / 'rendered', profile)
    result = inspect_output(build / 'rendered')
    if any(digest(p) != identity['source_sha256'] for p in (snapshot, source)):
        raise ValueError('渲染期间源文件变化')
    (build / 'manifest.json').write_text(json.dumps({**identity, **result}, indent=2), encoding='utf-8')
    build.rename(target)
    return dict(status='miss', directory=str(target), pages=result['page_count'])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source')
    parser.add_argument('--config')
    parser.add_argument('--cache-dir')
    parser.add_argument('--command', type=json.loads, help='可信命令的 JSON 参数数组')
    args = parser.parse_args()
    try:
        print(json.dumps(render(args.source, args.config, args.command, args.cache_dir)))
    except Exception as exc:
        sys.exit(f'视觉验收未完成，保留草稿。{exc}')
