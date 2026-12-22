"""Instala un acceso directo de Alejandría para el usuario actual."""

import sys
from pathlib import Path


def _argumento_desktop(argumento):
    """Cita una ruta para el campo Exec de un .desktop (especificación Freedesktop)."""
    argumento = str(argumento)
    argumento = argumento.replace("\\", "\\\\")
    argumento = argumento.replace('"', '\\"')
    argumento = argumento.replace("$", "\\$")
    argumento = argumento.replace("`", "\\`")
    return f'"{argumento}"'


def instalar():
    proyecto = Path(__file__).resolve().parent
    python_venv = proyecto / ".venv" / "bin" / "python"
    python_elegido = python_venv if python_venv.is_file() else Path(sys.executable)
    gui = proyecto / "gui.py"
    icono = proyecto / "icono.svg"
    if not gui.is_file() or not icono.is_file():
        raise FileNotFoundError("Faltan gui.py o icono.svg junto al instalador.")

    carpeta = Path.home() / ".local" / "share" / "applications"
    carpeta.mkdir(parents=True, exist_ok=True)
    destino = carpeta / "alejandria.desktop"
    texto = (
        "[Desktop Entry]\n"
        "Version=1.0\n"
        "Type=Application\n"
        "Name=Alejandría\n"
        "Comment=Mi biblioteca personal de EPUB y PDF\n"
        f"Exec={_argumento_desktop(python_elegido)} {_argumento_desktop(gui)}\n"
        f"Path={proyecto}\n"
        f"Icon={icono}\n"
        "Terminal=false\n"
        "Categories=Office;Education;\n"
        "StartupNotify=true\n"
    )
    destino.write_text(texto, encoding="utf-8")
    destino.chmod(0o644)
    print(f"Acceso directo instalado en: {destino}")
    print(f"Intérprete Python: {python_elegido}")
    print("Busca 'Alejandría' en el menú de aplicaciones de CachyOS.")


if __name__ == "__main__":
    instalar()
