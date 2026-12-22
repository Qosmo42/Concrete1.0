# Exit code 0 when this Python can run the app: 3.8+, with tkinter and pythonw.exe.
import os, sys
import tkinter
sys.exit(0 if sys.version_info >= (3, 8) and os.path.exists(os.path.join(os.path.dirname(sys.executable), "pythonw.exe")) else 1)
