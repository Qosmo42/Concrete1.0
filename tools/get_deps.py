#!/usr/bin/env python3
"""Downloads what the build and the tests need into deps/ and checks every file against a fixed SHA-256.

  python3 tools/get_deps.py            everything
  python3 tools/get_deps.py --tests    only what the tests on this computer need (no compiler for the car)

Nothing here is part of this repository: see NOTICE.md for the licences."""
import hashlib, io, os, platform, shutil, sys, tarfile, time, urllib.request, zipfile
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); DEPS = os.path.join(ROOT, "deps")
ZIG = {("Darwin", "arm64"): ("aarch64-macos", "3cc2bab367e185cdfb27501c4b30b1b0653c28d9f73df8dc91488e66ece5fa6b"),
       ("Darwin", "x86_64"): ("x86_64-macos", "375b6909fc1495d16fc2c7db9538f707456bfc3373b14ee83fdd3e22b3d43f7f"),
       ("Linux", "x86_64"): ("x86_64-linux", "02aa270f183da276e5b5920b1dac44a63f1a49e55050ebde3aecc9eb82f93239"),
       ("Linux", "aarch64"): ("aarch64-linux", "958ed7d1e00d0ea76590d27666efbf7a932281b3d7ba0c6b01b0ff26498f667f")}
UPSTREAM = "https://raw.githubusercontent.com/valinet/nbt-aacp/be19f03d58da62f6528e1e372c041db5efacb4dc/"
PLUGIN = (("aa_entry_plugin.cpp", "a21016ad3b2a52245fb0a1d595592346f2b3fdf96237ca3ca2e6265809389ab8"),
          ("nbt_image_abi.hpp", "21b3619a90de6d5167dd31f230895201a906eeddd0f0e6cd7037bad747a535af"),
          ("pdc_state.hpp", "c8c3b5c09a6506cffad7539b7778fc0a394d96ce15d56d0da21230142aaf8bae"))
PLUGIN_LICENSE = "4152000822a9c21068a4a66fb3bef5cd8d01e76273bd2dc79ab31a0b231468fc"
LINUX_FIRMWARE = "https://gitlab.com/kernel-firmware/linux-firmware/-/raw/20261124/"     # a dated tag, not the moving main
# lwIP 2.2.1, BSD-3-Clause: (top folder in the zip, URL, SHA-256). Both have the same sources, only the line ends differ; the second when
# the first does not answer. tools/make_release.py names them in the zip's SOURCE.txt
LWIP = (("lwip-STABLE-2_2_1_RELEASE", "https://github.com/lwip-tcpip/lwip/archive/refs/tags/STABLE-2_2_1_RELEASE.zip",
         "2fdef2de21a907f7d590e91d46ff041e2bd0407f0ab1e82c37d7d39d60cbfd78"),
        ("lwip-2.2.1", "https://download.savannah.nongnu.org/releases/lwip/lwip-2.2.1.zip",
         "7b622662dba2383d71f874f2e494b54ae948531559c17acbe75797966d646878"))

# what the Windows zip has beside the other one: Python's "embeddable package" and the libraries of requirements.txt, all unchanged.
# tools/make_release.py unpacks them into python/, and names them in the zip's SOURCE.txt. (file name, URL, SHA-256); licences: NOTICE.md
PYPI = "https://files.pythonhosted.org/packages/"
WINDOWS = tuple((url.rsplit("/", 1)[1], url, sha) for url, sha in (
    ("https://www.python.org/ftp/python/3.14.11/python-3.14.11-embed-amd64.zip", "52b9775fe08eb7344068fb2ea161482cd78fdccbbe921603271cd60aaaec5964"),
    # only for its window library, tkinter with Tcl/Tk, which the embeddable package lacks
    ("https://www.python.org/ftp/python/3.14.11/python-3.14.11-amd64.zip", "3cc72b5a42e613a1927f9fcf8c595760164fb488ec86db37bda4d6c6f0e75d6e"),
    # the licences of the parts of Python that its LICENSE.txt leaves out (Expat, zlib, libmpdec, ...): from the documentation of the same version
    ("https://raw.githubusercontent.com/python/cpython/v3.14.11/Doc/license.rst", "8a7329b25131f64b2bea284155f0824876b1af9f4a2f970e6335751d97dfa6dd"),
    (PYPI + "15/f8/c7bd0ef12954a81a1d3cea60a13946bd9a49a0036a5927770c461eade7ae/paramiko-3.5.1-py3-none-any.whl", "43b9a0501fc2b5e70680388d9346cf252cfb7d00b0667c39e80eb43a408b8f61"),
    (PYPI + "18/83/bf4889a36372945397435ab22b9129de03c8c3c6ae5f511fdb160e97797f/cryptography-51.0.1-cp311-abi3-win_amd64.whl", "4cff43c6fde29acf0466adca952a9be5832e08fc4486d2e2bc500578b15c4854"),
    (PYPI + "81/51/1bdc534261dcf82057a9918077542e1ada017df96edaa68ae265f57092a6/bcrypt-5.1.0-cp39-abi3-win_amd64.whl", "d9e79c79748f58817e1b74dcf9b6d838b6079e4b6a5065bb8a2dd8dcc4e62629"),
    (PYPI + "41/ad/334600e8cacc7d86587fe5f565480fde569dfb487389c8e1be56ac21d8ac/pynacl-1.6.2-cp38-abi3-win_amd64.whl", "62985f233210dee6548c223301b6c25440852e13d59a8b81490203c3227c5ba0"),
    (PYPI + "a7/06/1c3e01e3ba14c39f6d10bfbac52753b7e22259e38088e5cfe1d704918690/cffi-2.1.1-cp314-cp314-win_amd64.whl", "3222ba5d678f80a030e6afbcc33dc1ae5cb45facabb61cee2c7016b8432fde48"),
    (PYPI + "b6/ae/315bbeee126a769cbde43cf4908acb4b40408d8bf8bbf334dd7368d8dadf/pycparser-3.12-py3-none-any.whl", "a076f3f489b39b43ed13563a1dafe42447445bec2e294154ec5c57fcdda4c85e")))


def get(url, sha):
    print("  " + url, flush=True)
    for again in (2, 1, 0):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "nbt-wireless-build"}), timeout=60) as r: data = r.read()
            break
        except OSError as e:
            print("    %s" % e, flush=True)
            if not again: raise
            time.sleep(3)
    found = hashlib.sha256(data).hexdigest()
    if found != sha: sys.exit("wrong SHA-256, nothing was saved\n  expected %s\n  got      %s" % (sha, found))
    return data


def put(name, data):
    path = os.path.join(DEPS, name); os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path + ".part", "wb") as f: f.write(data)
    os.replace(path + ".part", path)


def have(name): return os.path.exists(os.path.join(DEPS, name))


def unpack(archive, top, name):
    """<top>/ of the archive becomes deps/<name>/, only when everything is there"""
    new = os.path.join(DEPS, name + ".part"); shutil.rmtree(new, ignore_errors=True); os.makedirs(new)
    archive(new); os.rename(os.path.join(new, top), os.path.join(DEPS, name)); shutil.rmtree(new)


def main():
    if sys.version_info < (3, 12): sys.exit("Python 3.12 or newer is needed, this is %s" % platform.python_version())
    tests = "--tests" in sys.argv[1:]
    if not have("lwip"):      # lwIP: LWIP above
        try: top, data = LWIP[0][0], get(*LWIP[0][1:])
        except OSError: top, data = LWIP[1][0], get(*LWIP[1][1:])
        unpack(zipfile.ZipFile(io.BytesIO(data)).extractall, top, "lwip")
    if not have("nbt_native_service.c"):      # only for the tests: how the host program finds phones
        put("nbt_native_service.c", get(UPSTREAM + "src/android_auto/nbt_native_service.c", "ed5a910ae62e17a95f91aadcfbb9ef0a412182572a8c709a2d1df0c4fd2cda6d"))
    if not tests:
        for name, sha in PLUGIN:              # the iDrive plugin of nbt-aacp, PolyForm Noncommercial 1.0.0: src/plugin/ changes it
            if not have("nbt-aacp/src/idrive/" + name):
                put("nbt-aacp/src/idrive/" + name, get(UPSTREAM + "src/idrive/" + name, sha))
        if not have("nbt-aacp/LICENSE"):
            put("nbt-aacp/LICENSE", get(UPSTREAM + "LICENSE", PLUGIN_LICENSE))
        if not have("rtw8821a_fw.bin"):       # the adapter's firmware, with its licence beside it
            put("LICENCE.rtlwifi_firmware.txt", get(LINUX_FIRMWARE + "LICENSES/LICENCE.rtlwifi_firmware.txt", "a61351665b4f264f6c631364f85b907d8f8f41f8b369533ef4021765f9f3b62e"))
            put("rtw8821a_fw.bin", get(LINUX_FIRMWARE + "rtw88/rtw8821a_fw.bin", "4693ece655044d96f81bd3f3e8db14dc352b493219c4fd0a75788a6fbd9eac3c"))
        if not have("zig"):                   # the compiler, MIT
            key = (platform.system(), platform.machine())
            if key not in ZIG: sys.exit("no Zig build listed for %s %s: macOS and Linux only, arm64 or x86_64" % key)
            name = "zig-%s-0.15.2" % ZIG[key][0]; data = get("https://ziglang.org/download/0.15.2/%s.tar.xz" % name, ZIG[key][1])
            unpack(lambda to: tarfile.open(fileobj=io.BytesIO(data), mode="r:xz").extractall(to, filter="data"), name, "zig")
        for name, url, sha in WINDOWS:        # Python and its libraries for the Windows zip
            if not have("windows/" + name): put("windows/" + name, get(url, sha))
    print("deps/ is complete")


if __name__ == "__main__":
    try: main()
    except OSError as e: sys.exit("not complete: %s. Run it again, what is there already stays" % e)
