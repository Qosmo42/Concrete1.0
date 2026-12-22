"""Operaciones SQLite y comandos de terminal del proyecto Alejandría."""

import argparse
import sqlite3
from contextlib import closing
from pathlib import Path

# La base de datos permanece en esta ubicación aunque muevas el código.
DB_PATH = Path.home() / ".local" / "share" / "alejandria" / "biblioteca.db"

# Orígenes posibles de versiones anteriores (no se borran al migrar).
BASES_ANTERIORES = [
    Path.home() / ".local" / "share" / "biblioteca" / "biblioteca.db",
    Path(__file__).resolve().parent / "biblioteca.db",
]


def iniciar_db():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)

    if not DB_PATH.exists():
        for antigua in BASES_ANTERIORES:
            if antigua.is_file():
                # backup() copia de forma segura incluso si la base está en modo WAL.
                with closing(sqlite3.connect(antigua)) as origen:
                    with closing(sqlite3.connect(DB_PATH)) as destino:
                        origen.backup(destino)
                break

    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS libros (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                titulo TEXT NOT NULL,
                ruta TEXT
            )
        """)
        columnas = {fila[1] for fila in conn.execute("PRAGMA table_info(libros)")}
        if "ruta" not in columnas:
            conn.execute("ALTER TABLE libros ADD COLUMN ruta TEXT")


def nuevo_libro(titulo, ruta):
    titulo = titulo.strip()
    ruta = ruta.strip()

    if not titulo:
        raise ValueError("El título no puede estar vacío.")
    if not ruta:
        raise ValueError("Debes indicar la ruta de un archivo.")

    archivo = Path(ruta).expanduser().resolve()
    if not archivo.is_file():
        raise FileNotFoundError(f"El archivo no existe: {archivo}")

    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            "INSERT INTO libros (titulo, ruta) VALUES (?, ?)",
            (titulo, str(archivo)),
        )


def listar_libros():
    with sqlite3.connect(DB_PATH) as conn:
        return conn.execute(
            "SELECT id, titulo, ruta FROM libros ORDER BY id DESC"
        ).fetchall()


def eliminar_libro(id_libro):
    with sqlite3.connect(DB_PATH) as conn:
        cursor = conn.execute("DELETE FROM libros WHERE id = ?", (id_libro,))
        return cursor.rowcount > 0


def main():
    parser = argparse.ArgumentParser(description="Gestión de Alejandría")
    acciones = parser.add_mutually_exclusive_group()
    acciones.add_argument("--agregar", type=str, help="Título del libro")
    acciones.add_argument("--listar", action="store_true", help="Listar los libros")
    acciones.add_argument("--eliminar", type=int, help="Eliminar libro por ID")
    parser.add_argument("--ruta", type=str, help="Ruta absoluta o relativa del archivo")
    args = parser.parse_args()

    iniciar_db()

    if args.agregar is not None:
        if not args.ruta:
            parser.error("Para añadir un libro, indica también --ruta")
        try:
            nuevo_libro(args.agregar, args.ruta)
        except (ValueError, OSError) as error:
            parser.error(str(error))
        print(f"Libro añadido: {args.agregar}")
    elif args.listar:
        libros = listar_libros()
        if not libros:
            print("There ain't no books, dude.")
        for id_libro, titulo, ruta in libros:
            print(f"ID: {id_libro} | Título: {titulo} | Ruta: {ruta or 'Sin ruta'}")
    elif args.eliminar is not None:
        if eliminar_libro(args.eliminar):
            print(f"Libro {args.eliminar} eliminado de la base de datos.")
        else:
            print(f"No existe el libro {args.eliminar}.")
    else:
        parser.print_help()


if __name__ == "__main__":
    main()
