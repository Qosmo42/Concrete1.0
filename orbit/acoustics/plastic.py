"""ABS assembly modes, release impulses and independent falling sounds."""
from clasp import Machine,sys
if __name__=='__main__':
    for seed in sys.argv[1:] or ('39','52'):Machine(int(seed)).record()
