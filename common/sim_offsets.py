"""Field offsets of a patch's C structs, straight from its source (arm-none-eabi-gcc), for the emulator tests.

    off = Offsets(src_path, "t6_state_t", include_dirs=[...])
    off["c.integ"] -> (offset, struct format)

Names of the shared regulator state (common/trv_core.h, core_t) can be given without "c.".
"""
import os, re, struct, subprocess, tempfile

CORE_STATE = ["integ", "last_pi", "last_move", "last_closed", "ref_sec", "d_sec", "u_pm", "err_dc", "tctrl_dc",
              "ref_temp", "cmd_pm", "tgt_pm", "last_setp", "moves", "closed", "hold", "d_n", "d_i", "rezero", "stock",
              "pend", "mode", "low_runs", "park"]
ALIASES = {"err": "err_dc", "tctrl": "tctrl_dc", "cmd": "cmd_pm", "tgt": "tgt_pm", "u": "u_pm"}


class Offsets:
    def __init__(self, src, type_name, fields, core_member="c", cflags=()):
        self.src, self.type_name, self.core_member = src, type_name, core_member
        self.map = {}
        paths = [self.path(f) for f in fields]
        T = type_name
        items = ",".join(f"__builtin_offsetof({T},{p}),sizeof((({T}*)0)->{p}),"
                         f"((__typeof__((({T}*)0)->{p}))-1<0)" for p in paths)
        c = f'#include "{os.path.abspath(src)}"\n__attribute__((section(".offs"),used)) const unsigned __offs[] = {{{items}}};\n'
        d = tempfile.mkdtemp()
        open(os.path.join(d, "o.c"), "w").write(c)
        subprocess.run(["arm-none-eabi-gcc", "-mcpu=cortex-m0plus", "-mthumb", "-std=c11", "-w", *cflags,
                               "-I", os.path.dirname(os.path.abspath(src)), "-c", "-o", os.path.join(d, "o.o"),
                               os.path.join(d, "o.c")], check=True, capture_output=True)
        subprocess.check_call(["arm-none-eabi-objcopy", "-O", "binary", "-j", ".offs", os.path.join(d, "o.o"),
                               os.path.join(d, "o.bin")])
        raw = open(os.path.join(d, "o.bin"), "rb").read()
        for i, f in enumerate(fields):
            off, size, signed = struct.unpack_from("<3I", raw, 12 * i)
            fmt = "<" + {1: "b", 2: "h", 4: "i"}[size] if signed else "<" + {1: "B", 2: "H", 4: "I"}[size]
            self.map[f] = (off, fmt)

    def path(self, f):
        f = ALIASES.get(f, f)
        if self.core_member and f in CORE_STATE:
            return f"{self.core_member}.{f}"
        return f

    def __getitem__(self, f):
        return self.map[f]


def struct_fields(src, type_name):
    """top-level field names of a typedef struct in the source (arrays and the core member skipped)"""
    s = open(src).read()
    end = s.index("} %s;" % type_name)
    body = s[s.rindex("typedef struct {", 0, end) + len("typedef struct {"):end]
    out = []
    for typ, names in re.findall(r"^\s+(u?int\d+_t)\s+([^;]+);", body, re.M):
        for n in names.split(","):
            n = n.strip()
            if n and "[" not in n:
                out.append(n)
    return out
