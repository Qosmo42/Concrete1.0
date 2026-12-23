"""把 src/ 构建到 dist/，并给静态资源追加 ?v=<戳> 绕过浏览器/代理缓存。

用法：
    python3 build.py                # 戳取环境变量 BUILD_STAMP，未设置则用当前时间戳
    BUILD_STAMP=v1.0.0 python3 build.py

构建规则：
  1) 复制 src/ 下的 css / js / lib / vendor / index.html 到 dist/
  2) 给本地引用的 .js / .css 追加 ?v=<戳>：
       - dist/index.html 的 <script src> / <link href>
       - dist/js|lib 内的 ES module 相对导入
       - pdftext.js 里 PDF worker 的 URL 回退路径
src/ 保持干净（不含 ?v=），每次构建用同一个戳重打全部引用。
"""
import os
import re
import shutil
import time

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC, DIST = os.path.join(ROOT, 'src'), os.path.join(ROOT, 'dist')
STAMP = (os.environ.get('BUILD_STAMP') or time.strftime('%Y%m%d%H%M%S')).strip()

shutil.rmtree(DIST, ignore_errors=True)
os.makedirs(DIST)
for item in ('css', 'js', 'lib', 'vendor', 'index.html'):
    s = os.path.join(SRC, item)
    d = os.path.join(DIST, item)
    shutil.copytree(s, d) if os.path.isdir(s) else shutil.copy2(s, d)

ATTR_RE = re.compile(r'\b(src|href)\s*=\s*"([^"]+)"')
LOCAL_RES_RE = re.compile(r'\.(?:js|css)(?=\?|$)')
ESM_RE = re.compile(r'''(\bfrom\s*|\bimport\s*)(['"])(\.{1,2}/[^'"\s]+\.js)\2''')
WORKER_RE = re.compile(r"""(['"])vendor/pdf\.worker\.min\.js\1""")


def stamp_html(text):
    n = 0

    def repl(m):
        nonlocal n
        attr, url = m.group(1), m.group(2)
        if '://' in url or url.startswith(('/', '#', 'data:', 'mailto:')) or not LOCAL_RES_RE.search(url):
            return m.group(0)
        if '?v=' in url:
            return m.group(0)
        n += 1
        return '%s="%s?v=%s"' % (attr, url, STAMP)

    out = ATTR_RE.sub(repl, text)
    left = [u for _, u in ATTR_RE.findall(out)
            if not ('://' in u or u.startswith(('/', '#', 'data:', 'mailto:')))
            and LOCAL_RES_RE.search(u) and '?v=' not in u]
    if left:
        raise SystemExit('版本戳注入不完整，未处理的引用: %s' % left)
    return out, n


def stamp_js(text):
    esm = worker = 0
    out = []
    for line in text.split('\n'):
        if not line.lstrip().startswith(('//', '/*', '*')):
            line, n_esm = ESM_RE.subn(
                lambda m: '%s%s%s?v=%s%s' % (m.group(1), m.group(2), m.group(3), STAMP, m.group(2)), line)
            line, n_work = WORKER_RE.subn(
                lambda m: '%svendor/pdf.worker.min.js?v=%s%s' % (m.group(1), STAMP, m.group(1)), line)
            esm += n_esm
            worker += n_work
        out.append(line)
    return '\n'.join(out), esm, worker


html_path = os.path.join(DIST, 'index.html')
html = open(html_path, encoding='utf-8').read()
html, n_html = stamp_html(html)
open(html_path, 'w', encoding='utf-8').write(html)

n_esm = n_worker = 0
for sub in ('js', 'lib'):
    for name in sorted(os.listdir(os.path.join(DIST, sub))):
        if not name.endswith('.js'):
            continue
        p = os.path.join(DIST, sub, name)
        text = open(p, encoding='utf-8').read()
        out, e, w = stamp_js(text)
        if out != text:
            open(p, 'w', encoding='utf-8').write(out)
        n_esm += e
        n_worker += w

n_files = sum(len(names) for _, _, names in os.walk(DIST))
print('dist files:', n_files, '| stamp:', STAMP)
print('stamped: html %d refs, esm %d imports, worker %d urls' % (n_html, n_esm, n_worker))
