#!/usr/bin/env python3
"""Is every command that our scripts call in the car (also in the stand-ins they write) a program of the NBT, listed in nbt-commands.txt,
or built into its shell, PD KSH 5.2.14? The NBT has no printf, for example. A new command: look in the car first, then add it there."""
import re, sys, os
here = os.path.dirname(os.path.abspath(__file__)); root = os.path.dirname(here)
files = sys.argv[1:] or [os.path.join(root, 'src', 'controller', x) for x in ('wireless.sh', 'bmw_iap.sh', 'cluster-trace.sh')]
# built into PD KSH 5.2.14 (man ksh), and keywords
builtins = set('''. : [ alias bg bind break builtin cd command continue echo eval exec exit export false fc fg getopts hash jobs
kill let print pwd read readonly return set shift test time times trap true typeset ulimit umask unalias unset wait whence
if then else elif fi case esac for while until do done in function select'''.split())
have = set(open(os.path.join(here, 'nbt-commands.txt'), encoding='utf-8').read().split())
pos = re.compile(r'(?:^|[;&|({`]|\$\()\s*((?:[A-Za-z_][A-Za-z_0-9]*=\S*\s+)*)([A-Za-z_][-\w.]*)(?![\w.=)|-])')
def plain(s):
    # quoted text is blanked (also over several lines), only $( ... ) in double quotes stays; the number of lines does not change
    out, i, q = [], 0, None
    while i < len(s):
        c = s[i]
        if q == "'":
            if c == "'": q = None; out.append("'")
            else: out.append('\n' if c == '\n' else ' ')
        elif q == '"':
            if c == '\\': out.append('  '); i += 2; continue
            if c == '"': q = None; out.append('"')
            elif s.startswith('$(', i) and not s.startswith('$((', i):
                d, j = 0, i
                while j < len(s):
                    if s[j] == '(': d += 1
                    elif s[j] == ')':
                        d -= 1
                        if d == 0: break
                    j += 1
                out.append(';' + s[i+2:j] + ';'); i = j + 1; continue
            else: out.append('\n' if c == '\n' else ' ')
        elif c == '#' and (i == 0 or s[i-1] in ' \t\n;'):
            j = s.find('\n', i); j = len(s) if j < 0 else j; out.append(' ' * (j - i)); i = j; continue
        else:
            if c in "'\"": q = c
            out.append(c)
        i += 1
    s = ''.join(out)
    s = re.sub(r'\$\(\([^()]*(?:\([^()]*\)[^()]*)*\)\)', '0', s)
    s = re.sub(r'\$\{[^}]*\}', '$X', s)
    return re.sub(r'\b(then|do|else|elif|if|while|until|exec|time)\b|!', ';', s)   # after these comes a command again
bad = 0
for f in files:
    txt = open(f, encoding='utf-8').read(); funcs = set(re.findall(r'([A-Za-z_]\w*)\s*\(\)\s*\{', txt))
    ends = set(re.findall(r"<<-?\s*'?([A-Za-z_]+)'?", txt))
    for n, code in enumerate(plain(txt).split('\n'), 1):
        if code.strip() in ends: continue
        for _, w in pos.findall(code):
            if w in builtins or w in funcs or w in have or w in ('REALUSB', 'UDIR'): continue   # places filled in by the controller
            print(f'NOT IN THE NBT: {os.path.relpath(f, root)}:{n}: {w}   | {txt.split(chr(10))[n-1].strip()[:100]}'); bad += 1
print(f'commands: {"GOOD" if not bad else f"{bad} not found"} ({len(have)} programs of the NBT in the list)')
sys.exit(1 if bad else 0)
