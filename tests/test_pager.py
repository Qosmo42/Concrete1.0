import os as _os
ROOT = _os.path.dirname(_os.path.dirname(_os.path.abspath(__file__)))
import pexpect, pyte, time, sys
child = pexpect.spawn("python3", ["-c", """
import importlib.machinery, importlib.util, sys
sys.argv=['x']
__file__='@ROOT@/tests/test_pdf.py'
exec(open('@ROOT@/tests/test_pdf.py').read().split('print(m.text_report')[0])
import os; os.environ['TERM']='linux'
lines = m.text_report(j.rec, color=False).split('\\n')
m.pager(lines, 'Report 1 of 1 - test', 'green')
print('PAGER-EXIT')
""".replace("@ROOT@", ROOT)], dimensions=(25, 80), env={"TERM": "linux", "PATH": "/usr/bin:/bin"}, timeout=20)
scr = pyte.Screen(80, 25); st = pyte.ByteStream(scr)
def pump(t=1.0):
    end = time.time() + t
    while time.time() < end:
        try: st.feed(child.read_nonblocking(65536, timeout=0.2))
        except (pexpect.TIMEOUT, pexpect.EOF): pass
def show(tag): print("---", tag); print("\n".join(l.rstrip() for l in scr.display))
pump(2.5); show("top")
child.send("\x1b[6~"); pump(1); show("page down")       # PgDn
child.send("\x1b[B\x1b[B\x1b[B"); pump(1); print("after 3x Down, line 2:", scr.display[2].rstrip())
child.send("\x1b[4~"); pump(1); show("End (bottom)")       # End
child.send("\x1b[1~"); pump(1); print("Home -> header/top:", scr.display[1].rstrip())
child.send("q"); pump(1.5); print("exit:", [l.rstrip() for l in scr.display if "PAGER-EXIT" in l])
