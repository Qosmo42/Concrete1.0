import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from PySide6.QtCore import QEvent, QPoint, QPointF, Qt
from PySide6.QtGui import QColor, QContextMenuEvent, QFont, QKeyEvent, QMouseEvent
from PySide6.QtTest import QTest
from PySide6.QtWidgets import QApplication, QSlider

import main


class SettingsTests(unittest.TestCase):
    def test_invalid_settings_are_not_overwritten(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "settings.json"
            original = "{ this is not valid json }"
            path.write_text(original, encoding="utf-8")

            with patch.object(main, "SETTINGS_FILE", path):
                settings = main.load_settings()

            self.assertEqual(settings["quotes"], main.DEFAULT_SETTINGS["quotes"])
            self.assertEqual(path.read_text(encoding="utf-8"), original)

    def test_non_finite_settings_recover_without_crashing(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "settings.json"
            original = '{"font_size": 1e999}'
            path.write_text(original, encoding="utf-8")

            with patch.object(main, "SETTINGS_FILE", path):
                settings = main.load_settings()

            self.assertEqual(
                settings["font_size"],
                main.DEFAULT_SETTINGS["font_size"],
            )
            self.assertEqual(path.read_text(encoding="utf-8"), original)

    def test_invalid_settings_are_backed_up_before_replacement(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "settings.json"
            original = '{"quotes": ["kept for recovery"],'
            path.write_text(original, encoding="utf-8")

            with patch.object(main, "SETTINGS_FILE", path):
                settings = main.load_settings()
                self.assertTrue(main.save_settings(settings))
                loaded = main.load_settings()

            backup = path.with_name("settings.json.corrupt")
            self.assertEqual(backup.read_text(encoding="utf-8"), original)
            self.assertEqual(
                loaded["quotes"],
                main.DEFAULT_SETTINGS["quotes"],
            )

    def test_settings_save_atomically_and_round_trip(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "settings.json"
            settings = json.loads(json.dumps(main.DEFAULT_SETTINGS))
            settings["quotes"] = ["A saved quote", "Another quote"]

            with patch.object(main, "SETTINGS_FILE", path):
                self.assertTrue(main.save_settings(settings))
                loaded = main.load_settings()

            self.assertEqual(loaded["quotes"], settings["quotes"])
            self.assertEqual(list(Path(directory).iterdir()), [path])

    def test_legacy_single_quote_is_migrated(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "settings.json"
            path.write_text(
                json.dumps({"quote": "A legacy quote"}),
                encoding="utf-8",
            )

            with patch.object(main, "SETTINGS_FILE", path):
                settings = main.load_settings()

            self.assertEqual(settings["quotes"], ["A legacy quote"])


class QuoteWidgetTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.application = QApplication.instance() or QApplication([])
        cls.temporary_directory = tempfile.TemporaryDirectory()
        cls.settings_path = Path(cls.temporary_directory.name) / "settings.json"
        main.SETTINGS_FILE = cls.settings_path

    @classmethod
    def tearDownClass(cls):
        cls.application.processEvents()

    def setUp(self):
        self.settings_path.write_text(
            json.dumps(
                {
                    "quotes": ["First quote", "A longer quote " * 35],
                    "current_quote_index": 0,
                    "auto_rotate": False,
                    "rotation_interval": 30,
                    "font_family": "Arial",
                    "font_size": 18,
                    "color": "#ffffff",
                    "background_color": "#202020",
                    "background_opacity": 70,
                    "position_x": 100,
                    "position_y": 100,
                }
            ),
            encoding="utf-8",
        )
        self.widget = main.QuoteWidget()

    def tearDown(self):
        self.widget.close()

    def test_startup_preserves_file_and_navigation_resizes(self):
        original = self.settings_path.read_text(encoding="utf-8")
        initial_height = self.widget.height()
        self.application.processEvents()
        self.assertEqual(self.widget.settings["current_quote_index"], 0)
        self.assertEqual(self.settings_path.read_text(encoding="utf-8"), original)

        self.widget.next_quote()

        self.assertEqual(self.widget.settings["current_quote_index"], 1)
        self.assertGreater(self.widget.height(), initial_height)
        self.assertEqual(
            json.loads(self.settings_path.read_text(encoding="utf-8"))[
                "current_quote_index"
            ],
            1,
        )
        self.widget.previous_quote()
        self.assertEqual(self.widget.settings["current_quote_index"], 0)

    def test_rotation_timer_tracks_settings(self):
        self.widget.settings["auto_rotate"] = True
        self.widget.settings["rotation_interval"] = 17
        self.widget.update_rotation_timer()

        self.assertTrue(self.widget.rotation_timer.isActive())
        self.assertEqual(self.widget.rotation_timer.interval(), 17000)

        self.widget.settings["auto_rotate"] = False
        self.widget.update_rotation_timer()
        self.assertFalse(self.widget.rotation_timer.isActive())

    def test_quote_transition_fades_in(self):
        self.widget.next_quote()
        self.assertEqual(self.widget.quote_opacity, 0)

        QTest.qWait(300)

        self.assertEqual(self.widget.quote_opacity, 1)

    def test_drag_persists_position_without_staying_on_top(self):
        self.assertTrue(
            self.widget.windowFlags()
            & Qt.WindowType.FramelessWindowHint
        )
        self.assertFalse(
            self.widget.windowFlags()
            & Qt.WindowType.WindowStaysOnTopHint
        )
        self.widget.show()
        self.application.processEvents()
        start = self.widget.label.mapToGlobal(QPoint(10, 10))
        target = start + QPoint(40, 40)
        QApplication.sendEvent(
            self.widget.label,
            QMouseEvent(
                QEvent.Type.MouseButtonPress,
                QPointF(10, 10),
                QPointF(start),
                Qt.MouseButton.LeftButton,
                Qt.MouseButton.LeftButton,
                Qt.KeyboardModifier.NoModifier,
            ),
        )
        QApplication.sendEvent(
            self.widget.label,
            QMouseEvent(
                QEvent.Type.MouseMove,
                QPointF(50, 50),
                QPointF(target),
                Qt.MouseButton.NoButton,
                Qt.MouseButton.LeftButton,
                Qt.KeyboardModifier.NoModifier,
            ),
        )
        QApplication.sendEvent(
            self.widget.label,
            QMouseEvent(
                QEvent.Type.MouseButtonRelease,
                QPointF(50, 50),
                QPointF(target),
                Qt.MouseButton.LeftButton,
                Qt.MouseButton.NoButton,
                Qt.KeyboardModifier.NoModifier,
            ),
        )
        self.application.processEvents()

        self.assertEqual(self.widget.pos(), QPoint(140, 140))
        saved = json.loads(self.settings_path.read_text(encoding="utf-8"))
        self.assertEqual(saved["position_x"], 140)
        self.assertEqual(saved["position_y"], 140)

    def test_right_click_opens_settings_from_quote_label(self):
        self.widget.show()
        self.application.processEvents()
        local_position = QPoint(10, 10)
        global_position = self.widget.label.mapToGlobal(local_position)
        QApplication.sendEvent(
            self.widget.label,
            QContextMenuEvent(
                QContextMenuEvent.Reason.Mouse,
                local_position,
                global_position,
            ),
        )
        self.application.processEvents()

        self.assertTrue(self.widget.settings_panel.isVisible())

    def test_quote_validation_and_crud(self):
        panel = self.widget.settings_panel
        self.assertEqual(self.widget.label.textFormat(), Qt.TextFormat.PlainText)
        existing_count = len(self.widget.settings["quotes"])
        panel.quote_input.setPlainText("   ")
        with patch.object(main.QMessageBox, "warning"):
            panel.add_quote()
        self.assertEqual(len(self.widget.settings["quotes"]), existing_count)

        panel.quote_input.setPlainText("New quote")
        panel.add_quote()
        self.assertEqual(self.widget.settings["quotes"][-1], "New quote")

        panel.quote_input.setPlainText("   ")
        with patch.object(main.QMessageBox, "warning"):
            panel.update_quote()
        self.assertEqual(self.widget.settings["quotes"][-1], "New quote")

        panel.quote_input.setPlainText("Updated quote")
        panel.update_quote()
        self.assertEqual(self.widget.settings["quotes"][-1], "Updated quote")

        panel.delete_quote()
        self.assertEqual(len(self.widget.settings["quotes"]), existing_count)

    def test_save_failure_is_reported_and_not_repeated(self):
        with (
            patch.object(main, "save_settings", return_value=False),
            patch.object(main.QMessageBox, "warning") as warning,
        ):
            self.widget.persist_settings()
            self.widget.persist_settings()

        warning.assert_called_once()

    def test_appearance_controls_persist(self):
        panel = self.widget.settings_panel
        self.assertIsInstance(panel.background_opacity, QSlider)
        self.assertEqual(panel.background_opacity.minimum(), 0)
        self.assertEqual(panel.background_opacity.maximum(), 100)
        self.assertGreaterEqual(panel.font_size.minimumWidth(), 120)
        self.assertGreaterEqual(panel.rotation_interval.minimumWidth(), 120)
        self.assertIn("spin-up.svg", panel.styleSheet())
        self.assertIn("spin-down.svg", panel.styleSheet())

        panel.font_size.setValue(22)
        panel.background_opacity.setValue(45)
        panel.auto_rotate.setChecked(True)
        panel.rotation_interval.setValue(19)

        panel.font_selector.setCurrentFont(QFont("Tahoma"))
        panel.font_selector.activated.emit(0)
        with patch.object(
            main.QColorDialog,
            "getColor",
            return_value=QColor("#123456"),
        ):
            panel.choose_text_color()
        with patch.object(
            main.QColorDialog,
            "getColor",
            return_value=QColor("#654321"),
        ):
            panel.choose_background_color()

        saved = json.loads(self.settings_path.read_text(encoding="utf-8"))
        self.assertEqual(self.widget.settings["font_size"], 22)
        self.assertEqual(self.widget.settings["background_opacity"], 45)
        self.assertEqual(panel.background_opacity_label.text(), "45%")
        self.assertTrue(self.widget.settings["auto_rotate"])
        self.assertEqual(self.widget.settings["rotation_interval"], 19)
        self.assertEqual(
            saved["font_family"],
            panel.font_selector.currentFont().family(),
        )
        self.assertEqual(saved["color"], "#123456")
        self.assertEqual(saved["background_color"], "#654321")
        self.assertTrue(self.widget.rotation_timer.isActive())
        self.assertEqual(self.widget.rotation_timer.interval(), 19000)

    def test_escape_requests_close(self):
        event = QKeyEvent(
            QEvent.Type.KeyPress,
            Qt.Key.Key_Escape,
            Qt.KeyboardModifier.NoModifier,
        )
        with patch.object(self.widget, "close") as close:
            self.widget.keyPressEvent(event)

        close.assert_called_once()


if __name__ == "__main__":
    unittest.main()
