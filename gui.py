"""Interfaz de Alejandría: colección y vista previa de EPUB/PDF."""

import sys
from pathlib import Path

from PySide6.QtCore import Qt, QSize, QUrl
from PySide6.QtGui import QDesktopServices, QIcon, QPixmap
from PySide6.QtPdf import QPdfDocument
from PySide6.QtWidgets import (
    QAbstractItemView,
    QApplication,
    QFileDialog,
    QFrame,
    QGridLayout,
    QGroupBox,
    QHBoxLayout,
    QHeaderView,
    QLabel,
    QLineEdit,
    QMessageBox,
    QPushButton,
    QTableWidget,
    QTableWidgetItem,
    QVBoxLayout,
    QWidget,
)

from biblioteca import DB_PATH, eliminar_libro, iniciar_db, listar_libros, nuevo_libro
from previsualizacion import leer_portada_epub

CARPETA_PROYECTO = Path(__file__).resolve().parent


class VentanaBiblioteca(QWidget):
    def __init__(self):
        super().__init__()
        self.setWindowTitle("Alejandría · Biblioteca personal")
        self.resize(1110, 660)
        self.setMinimumSize(850, 500)

        icono = CARPETA_PROYECTO / "icono.svg"
        if icono.is_file():
            self.setWindowIcon(QIcon(str(icono)))

        self.campo_titulo = QLineEdit()
        self.campo_titulo.setPlaceholderText("Título del libro")
        self.campo_ruta = QLineEdit()
        self.campo_ruta.setPlaceholderText("Selecciona un archivo EPUB o PDF…")

        boton_examinar = QPushButton("Examinar…")
        boton_agregar = QPushButton("Añadir libro")
        boton_eliminar = QPushButton("Eliminar seleccionado")
        boton_actualizar = QPushButton("Actualizar")
        boton_abrir = QPushButton("Abrir archivo")

        self.tabla = QTableWidget(0, 3)
        self.tabla.setHorizontalHeaderLabels(["ID", "Título", "Ruta absoluta"])
        self.tabla.setSelectionBehavior(QAbstractItemView.SelectionBehavior.SelectRows)
        self.tabla.setSelectionMode(QAbstractItemView.SelectionMode.SingleSelection)
        self.tabla.setEditTriggers(QAbstractItemView.EditTrigger.NoEditTriggers)
        self.tabla.verticalHeader().setVisible(False)
        self.tabla.horizontalHeader().setSectionResizeMode(
            0, QHeaderView.ResizeMode.ResizeToContents
        )
        self.tabla.horizontalHeader().setSectionResizeMode(
            1, QHeaderView.ResizeMode.Interactive
        )
        self.tabla.setColumnWidth(1, 225)
        self.tabla.horizontalHeader().setSectionResizeMode(
            2, QHeaderView.ResizeMode.Stretch
        )

        formulario = QGridLayout()
        formulario.addWidget(QLabel("Título:"), 0, 0)
        formulario.addWidget(self.campo_titulo, 0, 1, 1, 2)
        formulario.addWidget(QLabel("Archivo:"), 1, 0)
        formulario.addWidget(self.campo_ruta, 1, 1)
        formulario.addWidget(boton_examinar, 1, 2)

        botones = QHBoxLayout()
        botones.addWidget(boton_agregar)
        botones.addWidget(boton_eliminar)
        botones.addWidget(boton_actualizar)

        seccion_izquierda = QVBoxLayout()
        seccion_izquierda.addWidget(QLabel("Añadir un libro"))
        seccion_izquierda.addLayout(formulario)
        seccion_izquierda.addLayout(botones)
        seccion_izquierda.addWidget(QLabel("Mi colección"))
        seccion_izquierda.addWidget(self.tabla)

        # Panel de previsualización de la derecha.
        self.etiqueta_portada = QLabel("Selecciona un archivo\no un libro de la tabla")
        self.etiqueta_portada.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.etiqueta_portada.setWordWrap(True)
        self.etiqueta_portada.setFixedSize(240, 335)
        self.etiqueta_portada.setFrameShape(QFrame.Shape.StyledPanel)
        self.etiqueta_portada.setStyleSheet("QLabel { border-radius: 6px; padding: 8px; }")

        self.etiqueta_info = QLabel("EPUB: portada · PDF: primera página")
        self.etiqueta_info.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.etiqueta_info.setWordWrap(True)
        self.etiqueta_info.setMinimumWidth(240)

        lateral = QGroupBox("Previsualización")
        lateral.setFixedWidth(286)
        diseno_lateral = QVBoxLayout(lateral)
        diseno_lateral.addWidget(self.etiqueta_portada, 0, Qt.AlignmentFlag.AlignHCenter)
        diseno_lateral.addWidget(self.etiqueta_info)
        diseno_lateral.addWidget(boton_abrir)
        diseno_lateral.addStretch()

        contenido = QHBoxLayout()
        contenido.addLayout(seccion_izquierda, 1)
        contenido.addWidget(lateral)

        etiqueta_db = QLabel(f"Base de datos: {DB_PATH}")
        etiqueta_db.setWordWrap(True)
        etiqueta_db.setTextInteractionFlags(Qt.TextInteractionFlag.TextSelectableByMouse)

        principal = QVBoxLayout(self)
        principal.addLayout(contenido)
        principal.addWidget(etiqueta_db)

        boton_examinar.clicked.connect(self.seleccionar_archivo)
        boton_agregar.clicked.connect(self.agregar_desde_ventana)
        boton_eliminar.clicked.connect(self.eliminar_desde_ventana)
        boton_actualizar.clicked.connect(self.actualizar_tabla)
        boton_abrir.clicked.connect(self.abrir_archivo)
        self.tabla.itemSelectionChanged.connect(self.previsualizar_seleccion)
        self.tabla.cellDoubleClicked.connect(lambda _fila, _col: self.abrir_archivo())
        self.campo_ruta.editingFinished.connect(self.previsualizar_ruta_escrita)

        self.actualizar_tabla()

    def seleccionar_archivo(self):
        ruta, _ = QFileDialog.getOpenFileName(
            self,
            "Seleccionar libro",
            str(Path.home()),
            "Libros (*.epub *.pdf *.mobi *.azw3);;Todos los archivos (*)",
        )
        if ruta:
            archivo = Path(ruta).expanduser().resolve()
            self.tabla.clearSelection()
            self.campo_ruta.setText(str(archivo))
            self.campo_titulo.setText(archivo.stem)
            self.mostrar_previsualizacion(str(archivo))

    def previsualizar_ruta_escrita(self):
        if self.campo_ruta.text().strip():
            self.tabla.clearSelection()
            self.mostrar_previsualizacion(self.campo_ruta.text())

    def mostrar_previsualizacion(self, ruta):
        self.etiqueta_portada.clear()
        self.etiqueta_portada.setPixmap(QPixmap())

        if not ruta:
            self._texto_portada("Selecciona un archivo\no un libro de la tabla")
            self.etiqueta_info.setText("EPUB: portada · PDF: primera página")
            return

        archivo = Path(ruta).expanduser().resolve()
        self.etiqueta_info.setText(archivo.name)
        self.etiqueta_info.setToolTip(str(archivo))

        if not archivo.is_file():
            self._texto_portada("No se encuentra el archivo en esa ruta")
            return

        extension = archivo.suffix.lower()
        if extension == ".epub":
            portada = leer_portada_epub(archivo)
            pixmap = QPixmap()
            if portada and pixmap.loadFromData(portada):
                self._establecer_portada(pixmap)
            else:
                self._texto_portada("EPUB sin portada disponible")
        elif extension == ".pdf":
            try:
                documento = QPdfDocument(self)
                try:
                    error = documento.load(str(archivo))
                    if error != QPdfDocument.Error.None_ or documento.pageCount() < 1:
                        self._texto_portada("PDF no disponible\no protegido")
                        return

                    tamano_pagina = documento.pagePointSize(0).toSize()
                    if tamano_pagina.width() < 1 or tamano_pagina.height() < 1:
                        self._texto_portada("No se pudo leer la página")
                        return
                    tamano = tamano_pagina.scaled(
                        QSize(480, 670), Qt.AspectRatioMode.KeepAspectRatio
                    )
                    imagen = documento.render(0, tamano)
                    if imagen.isNull():
                        self._texto_portada("No se pudo generar la miniatura")
                    else:
                        self._establecer_portada(QPixmap.fromImage(imagen))
                finally:
                    documento.close()
            except (OSError, RuntimeError, ValueError):
                self._texto_portada("No se pudo abrir este PDF")
        else:
            self._texto_portada(
                "Vista previa no disponible\npara este formato"
            )

    def _establecer_portada(self, pixmap):
        ajustada = pixmap.scaled(
            QSize(220, 315),
            Qt.AspectRatioMode.KeepAspectRatio,
            Qt.TransformationMode.SmoothTransformation,
        )
        self.etiqueta_portada.setText("")
        self.etiqueta_portada.setPixmap(ajustada)

    def _texto_portada(self, mensaje):
        self.etiqueta_portada.setText(mensaje)

    def previsualizar_seleccion(self):
        seleccion = self.tabla.selectionModel().selectedRows()
        if seleccion:
            fila = seleccion[0].row()
            item_ruta = self.tabla.item(fila, 2)
            if item_ruta:
                ruta = item_ruta.data(Qt.ItemDataRole.UserRole)
                self.mostrar_previsualizacion(ruta or "")

    def agregar_desde_ventana(self):
        try:
            nuevo_libro(self.campo_titulo.text(), self.campo_ruta.text())
        except (ValueError, OSError) as error:
            QMessageBox.warning(self, "No se pudo añadir", str(error))
            return

        self.campo_titulo.clear()
        self.campo_ruta.clear()
        self.actualizar_tabla()
        if self.tabla.rowCount():
            self.tabla.selectRow(0)

    def actualizar_tabla(self):
        libros = listar_libros()
        seleccion_anterior = self.tabla.selectionModel().selectedRows()
        id_anterior = None
        if seleccion_anterior:
            item = self.tabla.item(seleccion_anterior[0].row(), 0)
            if item:
                id_anterior = int(item.text())

        self.tabla.blockSignals(True)
        try:
            self.tabla.setRowCount(len(libros))
            fila_recuperada = -1
            for fila, (id_libro, titulo, ruta) in enumerate(libros):
                self.tabla.setItem(fila, 0, QTableWidgetItem(str(id_libro)))
                self.tabla.setItem(fila, 1, QTableWidgetItem(titulo))
                item_ruta = QTableWidgetItem(ruta or "Sin ruta")
                item_ruta.setData(Qt.ItemDataRole.UserRole, ruta)
                self.tabla.setItem(fila, 2, item_ruta)
                if id_libro == id_anterior:
                    fila_recuperada = fila
            self.tabla.clearSelection()
            if fila_recuperada >= 0:
                self.tabla.selectRow(fila_recuperada)
        finally:
            self.tabla.blockSignals(False)

        if fila_recuperada >= 0:
            self.previsualizar_seleccion()
        elif not self.campo_ruta.text().strip():
            self.mostrar_previsualizacion("")

    def _ruta_elegida(self):
        seleccion = self.tabla.selectionModel().selectedRows()
        if seleccion:
            item = self.tabla.item(seleccion[0].row(), 2)
            return item.data(Qt.ItemDataRole.UserRole) if item else None
        return self.campo_ruta.text().strip() or None

    def abrir_archivo(self):
        ruta = self._ruta_elegida()
        if not ruta or not Path(ruta).is_file():
            QMessageBox.information(self, "Archivo no encontrado", "Selecciona un archivo existente.")
            return
        if not QDesktopServices.openUrl(QUrl.fromLocalFile(str(Path(ruta).resolve()))):
            QMessageBox.warning(self, "No se pudo abrir", "No hay una aplicación asociada a este archivo.")

    def eliminar_desde_ventana(self):
        seleccion = self.tabla.selectionModel().selectedRows()
        if not seleccion:
            QMessageBox.information(self, "Sin selección", "Selecciona un libro de la tabla.")
            return

        fila = seleccion[0].row()
        id_libro = int(self.tabla.item(fila, 0).text())
        titulo = self.tabla.item(fila, 1).text()

        respuesta = QMessageBox.question(
            self,
            "Confirmar eliminación",
            f"¿Eliminar «{titulo}» de la base de datos?\nEl archivo físico NO se borrará.",
            QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
            QMessageBox.StandardButton.No,
        )
        if respuesta == QMessageBox.StandardButton.Yes:
            eliminar_libro(id_libro)
            self.actualizar_tabla()


def main():
    iniciar_db()
    app = QApplication(sys.argv)
    ventana = VentanaBiblioteca()
    ventana.show()
    sys.exit(app.exec())


if __name__ == "__main__":
    main()
