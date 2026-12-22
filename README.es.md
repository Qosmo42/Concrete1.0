# Alejandría

[English](README.md)

Aplicación de escritorio para catalogar ebooks locales, desarrollada en Python con PySide6 (Qt) y SQLite para mi portátil con CachyOS. Evolucionó desde una herramienta CLI a una interfaz gráfica con previsualización.

## Funcionalidades

- Añadir, listar, eliminar y abrir libros desde la interfaz gráfica.
- CLI con operaciones sobre la misma base de datos.
- Persistencia SQLite en `~/.local/share/alejandria/biblioteca.db`.
- Migración automática desde versiones anteriores sin borrar la base de origen.
- Extracción de portadas EPUB a partir de ZIP/XML/OPF.
- Vista previa de primera página de PDF con QtPdf y mensajes de error.
- Lanzador de escritorio Linux `.desktop`, sin necesidad de administrador.
- MOBI y AZW3 se pueden registrar y abrir, pero sin miniatura.

Al eliminar una entrada no se borra el fichero físico.

## Arquitectura

```mermaid
flowchart TD
    A["GUI PySide6 · gui.py"] --> B["Catálogo · biblioteca.py"]
    C["CLI · biblioteca.py"] --> B
    B --> D[("SQLite")]
    A --> E["Portada EPUB · previsualizacion.py"]
    A --> F["QtPdf / apertura de archivos"]
    E --> G["Libros existentes"]
    F --> G
    H["Instalador del lanzador"] --> A
```

## Instalación

Python 3.10+, pip y un entorno gráfico Linux con sus dependencias Qt:

```bash
git clone https://github.com/pablopez11/alejandria.git
cd alejandria
python -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python gui.py
```

Si usas Fish, puedes activar el entorno con `source .venv/bin/activate.fish`; para Bash, `source .venv/bin/activate`.

### CLI y acceso directo

```bash
.venv/bin/python biblioteca.py --agregar "Libro de ejemplo" --ruta "/ruta/libro.epub"
.venv/bin/python biblioteca.py --listar
.venv/bin/python biblioteca.py --eliminar 1
.venv/bin/python instalar_lanzador.py
```

El lanzador se instala en `~/.local/share/applications/alejandria.desktop`. Vuelve a generarlo si mueves el proyecto.

## Pruebas

```bash
python -m unittest discover -s tests -v
```

Pruebas con ficheros sintéticos y directorios temporales: registro, eliminación segura, migración y extracción de portada. La configuración de GitHub Actions ejecutará estas pruebas tras la publicación. La interfaz Qt y la previsualización PDF requieren una validación visual independiente.

## Estructura

| Archivo | Función |
|---|---|
| `biblioteca.py` | SQLite y CLI |
| `gui.py` | Interfaz PySide6 |
| `previsualizacion.py` | Extracción de portada EPUB |
| `instalar_lanzador.py` | Generación del acceso directo |
| `tests/` | Pruebas unitarias |
| `.github/workflows/tests.yml` | Integración continua |

## Limitaciones

Guarda rutas absolutas: al mover un libro, la referencia puede quedar invalidada. No sincroniza progreso, no aloja archivos ni elimina DRM. Como mejoras pendientes: edición y filtros, rutas relativas/portables, importación/exportación y pruebas de GUI.

**Código original v2.1 conservado.** Para el portfolio se añaden documentación, pruebas y configuración de CI. Instrucciones originales: [README.original.md](README.original.md).

Competencias: Python, SQLite, PySide6/Qt, XML, ZIP, CLI, Linux, pruebas automatizadas.
