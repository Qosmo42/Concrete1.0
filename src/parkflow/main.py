from __future__ import annotations
import argparse
import logging
import os
import sys
from pathlib import Path
from PySide6.QtWidgets import QApplication, QMessageBox
from PySide6.QtGui import QFont, QIcon
from parkflow.application.services import ParkingService
from parkflow.infrastructure.database import ParkingRepository, user_data_dir
from parkflow.presentation.main_window import MainWindow, asset_path


def configure_logging(data_dir: Path) -> None:
    data_dir.mkdir(parents=True, exist_ok=True)
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
        handlers=[logging.FileHandler(data_dir / "parkflow.log", encoding="utf-8")],
        force=True,
    )


def main() -> int:
    parser = argparse.ArgumentParser(description="ParkFlow - navegação interna de estacionamento")
    parser.add_argument("--db", help="Caminho alternativo para banco SQLite (útil para testes)")
    args = parser.parse_args()
    data_dir = Path(args.db).parent if args.db else user_data_dir()
    try:
        configure_logging(data_dir)
        app = QApplication(sys.argv)
        app.setApplicationName("ParkFlow")
        app.setOrganizationName("ParkFlow Acadêmico")
        app.setWindowIcon(QIcon(str(asset_path("app.ico"))))
        app.setFont(QFont("Segoe UI", 10))
        repository = ParkingRepository(args.db, initialize=False)
        service = ParkingService(repository)
        window = MainWindow(service)
        window.show()
        logging.getLogger("parkflow").info("Aplicativo inicializado; banco: %s", repository.db_path)
        return app.exec()
    except Exception as exc:
        logging.getLogger("parkflow").exception("Falha fatal na inicialização")
        # Também permite diagnóstico se a janela não chegou a ser criada.
        try:
            app = QApplication.instance() or QApplication(sys.argv)
            QMessageBox.critical(None, "ParkFlow — erro ao iniciar",
                                 f"O aplicativo não conseguiu iniciar.\n\n{exc}\n\nConsulte parkflow.log na pasta de dados do usuário.")
        except Exception:
            print(f"Falha ao iniciar ParkFlow: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
