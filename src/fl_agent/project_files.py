"""Preserve native FL output, safely publish packed resources and unchanged FLP bytes."""
import os
import shutil
import stat
import uuid
import zipfile
from pathlib import Path, PureWindowsPath
from .errors import AgentError
from .manifest import sha256

MAX_MEMBERS = 4096
MAX_PROJECT_BYTES = 512 * 1024 * 1024
MAX_TOTAL_BYTES = 2 * 1024 * 1024 * 1024
_RESERVED = {"CON", "PRN", "AUX", "NUL", *("COM"+str(i) for i in range(1,10)), *("LPT"+str(i) for i in range(1,10))}


def _invalid(message):
    raise AgentError("PROJECT_CONTAINER_INVALID", message)


def _member_path(parent, member):
    name = member.filename.replace("\\", "/")
    parts = name.rstrip("/").split("/")
    if not name or name.startswith("/") or PureWindowsPath(name).drive:
        _invalid("Absolute or empty native archive path")
    for part in parts:
        if (part in ("", ".", "..") or part.rstrip(" .") != part or
            any(ord(c)<32 or c in '<>:"|?*' for c in part) or
            part.split(".",1)[0].upper() in _RESERVED):
            _invalid("Unsafe Windows native archive path")
    if stat.S_ISLNK(member.external_attr >> 16):
        _invalid("Native archive symlinks are not supported")
    output = parent.joinpath(*parts)
    for ancestor in (output, *output.parents):
        if ancestor == parent:
            break
        if ancestor.is_symlink() or getattr(ancestor, "is_junction", lambda:False)():
            _invalid("Packed output crosses a filesystem link")
    output = output.resolve()
    if not output.is_relative_to(parent):
        _invalid("Native archive output escapes project directory")
    return output


def normalize_native_save(filename):
    path = Path(filename).resolve()
    if not path.is_file():
        raise AgentError("PROJECT_OUTPUT_MISSING", "FL did not create the output file", {"state_may_have_changed":True})
    with path.open("rb") as source:
        header = source.read(4)
    if header == b"FLhd":
        return {"path":str(path), "bytes":path.stat().st_size, "sha256":sha256(path),
                "native_container":None, "project_data_rewritten":False,
                "verification":"native-file-header-and-container"}
    if header != b"PK\x03\x04":
        raise AgentError("PROJECT_OUTPUT_INVALID", "Output is not an FL project")
    archive = path.with_suffix(path.suffix + ".native.zip")
    if archive.exists():
        raise AgentError("OUTPUT_EXISTS", "Native container sidecar already exists")
    staging = path.parent / (".fl-agent-save-" + uuid.uuid4().hex)
    staged = []
    published = []
    archive_published = False
    try:
        with zipfile.ZipFile(path) as z:
            members = z.infolist()
            if len(members) > MAX_MEMBERS or sum(x.file_size for x in members) > MAX_TOTAL_BYTES:
                _invalid("Native archive exceeds extraction limits")
            projects = [m for m in members if not m.is_dir() and m.filename.lower().endswith(".flp")]
            if len(projects) != 1 or projects[0].file_size > MAX_PROJECT_BYTES:
                _invalid("Native archive must contain exactly one bounded FL project")
            project = projects[0]
            outputs = {}
            assets = []
            for member in members:
                output = _member_path(path.parent, member)
                key = str(output).casefold()
                if key in outputs:
                    _invalid("Duplicate or case-aliased native archive member")
                outputs[key] = (output, member.is_dir())
                if member == project or member.is_dir():
                    continue
                if key in (str(path).casefold(), str(archive).casefold()):
                    _invalid("Packed resource conflicts with project/container output")
                if output.exists():
                    raise AgentError("OUTPUT_EXISTS", "Native packed resource would overwrite an existing file", {"path":str(output)})
                assets.append((member, output))
            # Reject file/directory collisions before staging, not halfway through publish.
            for output, is_dir in outputs.values():
                for ancestor in output.parents:
                    if ancestor == path.parent:
                        break
                    known = outputs.get(str(ancestor).casefold())
                    if known and not known[1]:
                        _invalid("Native archive has a file/directory collision")
                    if ancestor.exists() and not ancestor.is_dir():
                        raise AgentError("OUTPUT_EXISTS", "Packed resource parent is a file", {"path":str(ancestor)})
            staging.mkdir()
            def stage(member):
                temp = staging / str(len(staged))
                staged.append(temp)
                with z.open(member) as source, temp.open("xb") as dest:
                    shutil.copyfileobj(source, dest, length=1024*1024)
                if temp.stat().st_size != member.file_size:
                    _invalid("Native member size mismatch")
                return temp
            project_temp = stage(project)
            with project_temp.open("rb") as source:
                if source.read(4) != b"FLhd":
                    _invalid("Native project header is invalid")
            # Fully decode/CRC-check all members before changing original FL output.
            prepared = [(stage(member), output) for member, output in assets]
        for temp, output in prepared:
            output.parent.mkdir(parents=True, exist_ok=True)
            # Same-filesystem hardlinks are atomic and refuse overwrite races.
            os.link(temp, output)
            published.append(str(output))
        # Preserve original container without overwriting an existing sidecar.
        os.link(path, archive)
        archive_published = True
        os.replace(project_temp, path)
        return {"path":str(path), "bytes":path.stat().st_size, "sha256":sha256(path),
                "native_container":str(archive), "packed_resources":published,
                "project_data_rewritten":False, "verification":"native-file-header-and-container"}
    except AgentError:
        raise
    except (OSError, zipfile.BadZipFile, RuntimeError) as exc:
        code = "PROJECT_CONTAINER_INVALID" if isinstance(exc, zipfile.BadZipFile) else "PROJECT_PUBLISH_FAILED"
        raise AgentError(code, str(exc), {"original_container_preserved":True,
                         "native_container":str(archive) if archive_published else str(path),
                         "published_resources":published, "state_may_have_changed":bool(published or archive_published)}) from exc
    finally:
        # Remove only exact owned staging files; no recursive delete or output rollback.
        for temp in staged:
            try:temp.unlink(missing_ok=True)
            except OSError:pass
        if staging.exists():
            try:staging.rmdir()
            except OSError:pass
