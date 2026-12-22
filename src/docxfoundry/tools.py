"""Find local executables without shell expansion or project-supplied commands."""

import shutil
import tomllib
from pathlib import Path


def tool(name: str) -> str | None:
    config = Path.home() / ".config" / "docxfoundry" / "tools.toml"
    if config.is_file():
        value = tomllib.loads(config.read_text("utf8")).get("tools", {}).get(name)
        if value:
            path = Path(value).expanduser()
            if not path.is_absolute() or not path.is_file():
                raise ValueError(f"Invalid path for {name} in {config}")
            return str(path)
    return shutil.which(name)


def require(name: str) -> str:
    path = tool(name)
    if not path:
        raise RuntimeError(f"Install {name} or set [tools].{name} in ~/.config/docxfoundry/tools.toml")
    return path


def pandoc() -> list[str]:
    path = tool("pandoc")
    return [path] if path else [require("quarto"), "pandoc"]
