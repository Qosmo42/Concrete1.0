"""bubblewrap sandbox for untrusted candidate code: no network, no credentials, no host files except
read-only /usr, clean environment, all capabilities dropped, rlimits applied inside the namespace."""
import os
import subprocess

LIMITS = ["--as=2147483648", "--nproc=256", "--cpu=900", "--fsize=268435456", "--nofile=1024", "--core=0"]


def bwrap_cmd(binds, argv, chdir="/work", env=None):
    cmd = ["bwrap", "--unshare-all", "--die-with-parent", "--new-session", "--cap-drop", "ALL", "--clearenv",
           "--ro-bind", "/usr", "/usr", "--symlink", "usr/lib", "/lib", "--symlink", "usr/lib64", "/lib64",
           "--symlink", "usr/bin", "/bin", "--ro-bind", "/etc/alternatives", "/etc/alternatives",
           "--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp", "--dir", "/work"]
    for src, dst, writable in binds:
        cmd += ["--bind" if writable else "--ro-bind", src, dst]
    base_env = {"PATH": "/usr/bin:/bin", "HOME": "/tmp", "LANG": "C.UTF-8", "PYTHONHASHSEED": "0",
                "PYTHONDONTWRITEBYTECODE": "1"}
    base_env.update(env or {})
    for k, v in base_env.items():
        cmd += ["--setenv", k, v]
    cmd += ["--chdir", chdir, "prlimit"] + LIMITS + ["--"] + list(argv)
    return cmd


def run(binds, argv, timeout, chdir="/work", env=None):
    cmd = bwrap_cmd(binds, argv, chdir=chdir, env=env)
    try:
        p = subprocess.run(cmd, capture_output=True, timeout=timeout)
        return {"returncode": p.returncode, "stdout": p.stdout.decode("utf-8", "replace"),
                "stderr": p.stderr.decode("utf-8", "replace"), "timed_out": False}
    except subprocess.TimeoutExpired as exc:
        return {"returncode": None, "stdout": (exc.stdout or b"").decode("utf-8", "replace"),
                "stderr": (exc.stderr or b"").decode("utf-8", "replace"), "timed_out": True}
