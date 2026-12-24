"""SSH to the NBT. Its root password is not in this repository: the environment variable NBT_PASSWORD, or it is asked for."""
import getpass, os, sys

HOST = "169.254.199.99"      # the NBT on the ENET cable
PORTS = (31, 22)             # 31: the SSH server of the usual unlock packages


def connect(host=HOST, port=None):
    try: import paramiko
    except ImportError: sys.exit("paramiko is missing: %s -m pip install -r requirements.txt" % ("py" if os.name == "nt" else "python3"))
    password = os.environ.get("NBT_PASSWORD") or getpass.getpass("root password of the NBT: ")
    last = None
    for p in ([port] if port else PORTS):
        c = paramiko.SSHClient()
        # A direct cable to a link-local address, and every NBT has its own key: there is nothing to compare it with
        c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
        try:
            c.connect(host, port=p, username="root", password=password, look_for_keys=False, allow_agent=False, timeout=10,
                      disabled_algorithms={"pubkeys": ["rsa-sha2-256", "rsa-sha2-512"]})     # its SSH server is old
            return c
        except paramiko.AuthenticationException: sys.exit("the NBT refused the password")
        except (OSError, paramiko.SSHException) as e: last = e; c.close()
    sys.exit("no connection to the NBT (%s). Is the ignition on and the ENET cable in?" % last)
