import io
import json
import os
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, LOCALAPPDATA=tmp):
    import updater as u

DLL = "ViceHook.dll"
MOD = "mods/A.dll"


def package(files):
    return u.Package("owner/mod", "v2.0.0", "mod.zip", u.sha(b"zip"), files)


class Updates(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        base = Path(folder.name)
        for obj in [patch.multiple(u, home=base, state=base/"installed.json", game=base/"game",
                                   closed=lambda: None, events=u.queue.Queue(), language="en"),
                    patch.object(u.sys, "argv", ["test"])]:
            obj.start()
            self.addCleanup(obj.stop)
        self.db = {}
        for key, f in [("vise", DLL), ("a", MOD)]:
            u.put(u.dest(f), b"old")
            self.db[key] = {"version":"1.0.0", "hash":{f:u.sha(b"old")}}
        u.state.write_text(json.dumps(self.db))
        self.batch = {"vise":("2.0.0",package({DLL:b"new","extra.txt":b"data"})),
                      "a":("2.0.0",package({MOD:b"new"}))}

    def unchanged(self):
        self.assertEqual(json.loads(u.state.read_text()), self.db)
        for f in (DLL, MOD):
            self.assertEqual(u.dest(f).read_bytes(), b"old")
        self.assertFalse(u.dest("extra.txt").exists())
        self.assertFalse((u.home/"pending").exists())

    def test_skip_shared_keep_auto(self):
        asked = []
        result = u.apply(self.batch, lambda p: asked.append(p))
        self.assertEqual([p.shared for p in asked], [[DLL]])
        self.assertEqual(list(result), ["a"])
        self.assertEqual(u.dest(MOD).read_bytes(), b"new")
        self.assertEqual(u.dest(DLL).read_bytes(), b"old")
        self.assertFalse(u.dest("extra.txt").exists())

    def test_all_review(self):
        u.sys.argv.append("--review")
        self.assertEqual(u.apply(self.batch, lambda p: False), {})
        self.unchanged()

    def test_install_and_backup(self):
        u.apply(self.batch, lambda p: True)
        self.assertEqual(u.dest(DLL).read_bytes(), b"new")
        self.assertEqual(next((u.home/"backups").glob("*/ViceHook.dll")).read_bytes(), b"old")
        self.assertEqual(json.loads(u.state.read_text())["vise"]["hash"][DLL],u.sha(b"new"))
        self.assertFalse((u.home/"pending").exists())

    def test_unchanged_shared(self):
        self.batch["vise"][1].files[DLL] = b"old"
        u.apply(self.batch, self.fail)
        self.assertTrue(u.dest("extra.txt").exists())

    def test_conflict(self):
        self.batch["a"][1].files["VICEHOOK.DLL"] = b"other"
        with self.assertRaisesRegex(ValueError, "conflict"):
            u.apply(self.batch, lambda p: True)
        self.unchanged()

    def test_protected(self):
        u.save_pref(DLL, {"mode":"local"})
        u.apply(self.batch, self.fail)
        self.assertEqual(u.dest(DLL).read_bytes(), b"old")

    def test_changed_after_preview(self):
        def edit(plan):
            u.put(u.dest(DLL), b"custom")
            return True
        with self.assertRaises(ValueError):
            u.apply(self.batch, edit)
        self.assertEqual(u.dest(DLL).read_bytes(), b"custom")

    def test_write_failure_and_restart(self):
        real = u.put
        for crash in (False, True):
            def fail(path, data):
                if path == u.state and data != json.dumps(self.db).encode():
                    raise OSError("disk")
                real(path, data)
            with patch.object(u, "put", fail), patch.object(u, "recover", (lambda: None) if crash else u.recover):
                with self.assertRaises(OSError):
                    u.apply(self.batch, lambda p: True)
            if crash:
                self.assertTrue((u.home/"pending").exists())
                self.assertEqual(u.dest(DLL).read_bytes(), b"new")
                u.recover()
            self.unchanged()

    def test_partial_write_failure(self):
        real = u.put
        def fail(path, data):
            if path == u.dest(MOD) and data == b"new":
                raise OSError("locked")
            real(path, data)
        with patch.object(u, "put", fail), self.assertRaises(OSError):
            u.apply(self.batch, lambda p: True)
        self.unchanged()

    def test_preview(self):
        files = {DLL:b"new", **{str(i):b"new" for i in range(15)}}
        p = u.Preview(package(files),{f:"missing" for f in files}|{DLL:u.sha(b"old")},files)
        for ru in (True, False):
            summary, lines, note = p.describe(ru)
            self.assertIn("15",summary)
            self.assertIn("личность" if ru else "publisher", note)
            self.assertIn("DLL", note)
            for token in ["owner/mod", "v2.0.0", "mod.zip", u.sha(b"zip"), u.sha(b"new"), u.sha(b"old"), " 14"]:
                self.assertIn(token,"\n".join(lines))

    def test_download_zip(self):
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("A.dll", b"new")
        blob = buf.getvalue()
        html = ('/owner/mod/releases/download/v2/mod.zip" sha256:'+u.sha(blob)).encode()
        with patch.object(u.web, "urlopen") as browser, patch.object(u, "fetch", side_effect=[html,blob,html,b"bad"]):
            browser.return_value.__enter__.return_value.url="https://github.com/owner/mod/releases/tag/v2"
            pkg = u.linked_asset(MOD,"owner/mod")
            self.assertEqual(pkg.files, {MOD:b"new"})
            self.assertEqual(pkg.digest, u.sha(blob))
            with self.assertRaisesRegex(ValueError, "checksum"):
                u.linked_asset(MOD,"owner/mod")

    def test_repair_preview_does_not_write(self):
        u.put(u.dest(DLL), b"custom")
        with patch.object(u,"fixed_package",return_value=package({DLL:b"old"})):
            plan,entry = u.prepare_repair("vise",[DLL],{DLL:u.sha(b"custom")})
        self.assertEqual(plan.shared,[DLL])
        self.assertEqual(u.dest(DLL).read_bytes(),b"custom")
        u.replace_files(plan.changes,plan.original,{"vise":entry})
        self.unchanged()

    def test_shared_names(self):
        for name in ["ViceHook.dll","HID.DLL","vise_core.dll","xinput1_4.dll"]:
            files = {name:b"test"}
            self.assertEqual(u.Preview(package(files),{name:"missing"},files).shared,[name])

    def test_scan_without_write(self):
        with patch.multiple(u, auto=False, scan=True, safe_detect=lambda:None,
                            release=lambda k,v:self.batch[k]):
            u.check()
        self.unchanged()
        self.assertIn(("vise","Available 2.0.0"),list(u.events.queue))

    def test_disabled_file_conflict(self):
        u.put(u.dest("extra.txt.disabled"),b"custom")
        with self.assertRaises(ValueError):
            u.apply(self.batch,self.fail)
        self.unchanged()

    @unittest.skipUnless(os.getenv("VODKA_TEST_UI") == "1","requires an interactive Windows desktop")
    def test_preview_in_main_window(self):
        import tkinter as tk
        for accept in (False, True):
            def click(root, plan, ru):
                def choose():
                    window = root.winfo_children()[-1]
                    frame = window.children["actions"]
                    frame.winfo_children()[int(accept)].invoke()
                root.after(300,choose)
                return real(root,plan,ru)
            real = u.confirm
            with patch.multiple(u, auto=True, scan=False, safe_detect=lambda:None,
                                release=lambda k,v:self.batch[k], launch=lambda:None,
                                confirm=click,language="ru" if accept else "en"):
                u.gui()
            self.assertEqual(u.dest(DLL).read_bytes(),b"new" if accept else b"old")
            self.assertEqual(u.dest("extra.txt").exists(),accept)


    def test_keep_and_next_update(self):
        def keep(plan):
            plan.keep = set(plan.existing)
            return True
        u.apply(self.batch, keep)
        self.assertEqual(u.dest(DLL).read_bytes(), b"old")
        self.assertEqual(u.dest("extra.txt").read_bytes(), b"data")
        self.assertTrue(u.is_local(DLL))
        u.apply({"vise":("3.0.0",package({DLL:b"third","extra.txt":b"more"}))}, self.fail)
        self.assertEqual(u.dest(DLL).read_bytes(), b"old")
        self.assertEqual(u.dest("extra.txt").read_bytes(), b"more")
        u.save_pref(DLL,None)
        self.assertIn(DLL,u.scan_items()["vise"][1])

    def test_keep_only_dll(self):
        def keep(plan):
            plan.keep = set(plan.existing)
            return True
        self.assertFalse(u.apply({"vise":("2.0.0",package({DLL:b"new"}))},keep))
        self.assertTrue(u.is_local(DLL))
        self.unchanged()

    def test_keep_rollback(self):
        def keep(plan):
            plan.keep=set(plan.existing)
            return True
        real=u.put
        def fail(path,data):
            if path==u.state and data!=json.dumps(self.db).encode():
                raise OSError("disk")
            real(path,data)
        for config in ({},{"test":{"mode":"local"}}):
            if config:
                u.save_pref("test",config["test"])
            with patch.object(u,"put",fail),self.assertRaises(OSError):
                u.apply(self.batch,keep)
            self.assertEqual(u.prefs(),config)
            self.unchanged()

    def test_missing_dll_not_excluded(self):
        changes={DLL:b"new","hid.dll":b"additional"}
        plan=u.Preview(package(changes),{DLL:u.sha(b"old"),"hid.dll":"missing"},changes)
        plan.keep=set(plan.existing)
        self.assertEqual(plan.writes,{"hid.dll":b"additional"})
        counts,lines,_=plan.describe(False)
        self.assertIn("Replace 0",counts)
        self.assertIn("Keep   "+DLL,lines)
