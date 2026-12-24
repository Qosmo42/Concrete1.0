"""Cross-platform secret storage.
macOS: the `security` CLI (login Keychain; no extra permission prompts).
Windows/Linux: the `keyring` package (Windows Credential Manager / Secret Service)."""
import getpass, subprocess, sys
USER = getpass.getuser()
def _kr():
    try:
        import keyring; return keyring
    except Exception: return None
def get(name):
    if sys.platform == "darwin":
        r = subprocess.run(["security", "find-generic-password", "-s", name, "-w"], capture_output=True, text=True)
        return r.stdout.strip() or None
    kr = _kr()
    try: return (kr.get_password(name, USER) or None) if kr else None
    except Exception: return None
def set(name, value):
    if sys.platform == "darwin":
        r = subprocess.run(["security", "add-generic-password", "-U", "-a", USER, "-s", name, "-w", value], capture_output=True, text=True)
        if r.returncode: raise RuntimeError("Keychain write failed: " + r.stderr.strip())
        return
    kr = _kr()
    if not kr: raise RuntimeError("The 'keyring' package is not installed (pip install keyring)")
    kr.set_password(name, USER, value)
def delete(name):
    if sys.platform == "darwin": subprocess.run(["security", "delete-generic-password", "-s", name], capture_output=True)
    else:
        kr = _kr()
        try: kr and kr.delete_password(name, USER)
        except Exception: pass
