# Alejandría v2.1

Aplicación de escritorio para registrar libros con SQLite. Añade vista previa de la portada del EPUB o de la primera página del PDF.

## Instalación en CachyOS con Fish

1. Copia **biblioteca.py, gui.py, previsualizacion.py, icono.svg, instalar_lanzador.py y requirements.txt** a `~/Documentos/alejandria/` (sobrescribe los scripts anteriores, pero **no borres** `.venv` ni ninguna base de datos antigua).
2. Abre una terminal Fish:

   ```fish
   cd ~/Documentos/alejandria
   source .venv/bin/activate.fish
   python -m pip install -r requirements.txt
   python gui.py
   ```

   Si ya tenías PySide6 instalado, puedes pasar directamente a `python gui.py`.

3. Selecciona un EPUB o PDF y comprueba la previsualización. También puedes seleccionar una fila de la tabla para ver su portada.

## Instalación del acceso directo al menú

Cuando hayas probado la GUI:

```fish
cd ~/Documentos/alejandria
.venv/bin/python instalar_lanzador.py
```

Se crea `~/.local/share/applications/alejandria.desktop` con las **rutas absolutas reales** de tu instalación. No se necesitan permisos de administrador. Aparecerá en el menú de aplicaciones como **Alejandría**.

Si luego cambias de sitio la carpeta del proyecto, ejecuta otra vez `instalar_lanzador.py` desde su nueva ubicación.

## Ubicación persistente de SQLite

La base de datos está en:

```text
~/.local/share/alejandria/biblioteca.db
```

En el primer arranque, si todavía no existe, se migran automáticamente los datos desde `~/.local/share/biblioteca/biblioteca.db` o desde un `biblioteca.db` junto al script (prioridad en ese orden). Se conserva el archivo original. Los EPUB y PDF no se mueven ni se copian: SQLite guarda sus rutas. No se modifica el contenido de tus libros.

## Formatos

- **EPUB**: portada interna del archivo si existe y es compatible (JPEG, PNG, WebP, GIF, BMP).
- **PDF**: primera página con QtPdf incluido en PySide6; PDF protegidos o dañados muestran aviso.
- **MOBI, AZW3**: se registran y se abren en su app asociada, pero aún no tienen miniatura.

## Uso con terminal

```fish
.venv/bin/python biblioteca.py --listar
.venv/bin/python biblioteca.py --agregar "Dune" --ruta "/ruta/al/libro.epub"
.venv/bin/python biblioteca.py --eliminar 1
```

Eliminar un registro nunca borra el fichero del disco. Si borras/mueves el archivo original, la vista previa no funcionará hasta actualizar la ruta.
