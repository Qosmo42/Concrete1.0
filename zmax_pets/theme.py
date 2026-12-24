"""Modern Black & Neon Blue QSS theme for ZMAX Pets."""

COLORS = {
    "bg_root": "#060910",
    "bg_sidebar": "#0A0F1A",
    "bg_card": "#0E1525",
    "bg_card_hover": "#131D33",
    "bg_input": "#090D16",
    "border": "#19263F",
    "border_neon": "#00B8FF",
    "neon": "#00C8FF",
    "neon_hover": "#33D6FF",
    "neon_dim": "#0077AA",
    "text_primary": "#EAF2FF",
    "text_secondary": "#8EA3C3",
    "text_muted": "#5A6E8C",
    "success": "#00E6A0",
    "danger": "#FF4D6D",
    "danger_bg": "#2A1019",
    "warning": "#FFB84D",
}

QSS = f"""
* {{
    font-family: "Segoe UI", "Tahoma", "Arial", sans-serif;
    color: {COLORS["text_primary"]};
    outline: none;
}}

QMainWindow, QWidget#RootWidget {{
    background-color: {COLORS["bg_root"]};
}}

QWidget#Sidebar {{
    background-color: {COLORS["bg_sidebar"]};
    border-left: 1px solid {COLORS["border"]};
    border-right: 1px solid {COLORS["border"]};
}}

QLabel#BrandTitle {{
    font-size: 19px;
    font-weight: 800;
    color: {COLORS["neon"]};
    letter-spacing: 0.5px;
}}

QLabel#BrandSub {{
    font-size: 11px;
    color: {COLORS["text_secondary"]};
}}

QLabel#PageTitle {{
    font-size: 24px;
    font-weight: 700;
    color: {COLORS["text_primary"]};
}}

QLabel#PageSubtitle {{
    font-size: 13px;
    color: {COLORS["text_secondary"]};
}}

QLabel#SectionTitle {{
    font-size: 15px;
    font-weight: 700;
    color: {COLORS["text_primary"]};
}}

QLabel#MutedLabel {{
    font-size: 12px;
    color: {COLORS["text_secondary"]};
}}

QLabel#SavedBadge {{
    font-size: 12px;
    font-weight: 600;
    color: {COLORS["success"]};
    background-color: rgba(0, 230, 160, 0.12);
    border: 1px solid rgba(0, 230, 160, 0.35);
    border-radius: 10px;
    padding: 4px 10px;
}}

QLabel#HeroBadge {{
    font-size: 11px;
    font-weight: 700;
    color: {COLORS["neon"]};
    background-color: rgba(0, 200, 255, 0.12);
    border: 1px solid rgba(0, 200, 255, 0.38);
    border-radius: 10px;
    padding: 3px 10px;
}}

QLabel#HeroTitle {{
    font-size: 28px;
    font-weight: 800;
    color: #FFFFFF;
}}

QLabel#HeroSubtitle {{
    font-size: 13px;
    color: #C2D4EE;
}}

QLabel#StatValue {{
    font-size: 26px;
    font-weight: 800;
    color: {COLORS["neon"]};
}}

QLabel#StatLabel {{
    font-size: 12px;
    color: {COLORS["text_secondary"]};
}}

QFrame#Card {{
    background-color: {COLORS["bg_card"]};
    border: 1px solid {COLORS["border"]};
    border-radius: 14px;
}}

QFrame#HeroCard {{
    background-color: {COLORS["bg_card"]};
    border: 1px solid rgba(0, 184, 255, 0.35);
    border-radius: 16px;
}}

QFrame#StatCard {{
    background-color: {COLORS["bg_card"]};
    border: 1px solid {COLORS["border"]};
    border-radius: 12px;
}}

QFrame#StatCard:hover {{
    border: 1px solid rgba(0, 184, 255, 0.5);
    background-color: {COLORS["bg_card_hover"]};
}}

QFrame#CharCard {{
    background-color: {COLORS["bg_card"]};
    border: 1px solid {COLORS["border"]};
    border-radius: 12px;
}}

QFrame#CharCard:hover {{
    border: 1px solid rgba(0, 200, 255, 0.6);
    background-color: {COLORS["bg_card_hover"]};
}}

QFrame#CharCard[active="true"] {{
    border: 1.5px solid {COLORS["neon"]};
    background-color: #0E1C33;
}}

QPushButton#NavBtn {{
    background-color: transparent;
    border: 1px solid transparent;
    border-radius: 10px;
    padding: 10px 14px;
    text-align: left;
    font-size: 13px;
    font-weight: 600;
    color: {COLORS["text_secondary"]};
}}

QPushButton#NavBtn:hover {{
    background-color: #101A2E;
    color: {COLORS["text_primary"]};
}}

QPushButton#NavBtn:checked {{
    background-color: rgba(0, 200, 255, 0.14);
    border: 1px solid rgba(0, 200, 255, 0.45);
    color: {COLORS["neon"]};
}}

QPushButton#PrimaryBtn {{
    background-color: #00C8FF;
    color: #03101C;
    border: 1px solid #00C8FF;
    border-radius: 10px;
    padding: 8px 18px;
    font-size: 13px;
    font-weight: 700;
}}

QPushButton#PrimaryBtn:hover {{
    background-color: {COLORS["neon_hover"]};
    border: 1px solid {COLORS["neon_hover"]};
}}

QPushButton#PrimaryBtn:pressed {{
    background-color: {COLORS["neon_dim"]};
    border: 1px solid {COLORS["neon_dim"]};
}}

QPushButton#PrimaryBtn:disabled {{
    background-color: #1A2B45;
    border: 1px solid #243958;
    color: {COLORS["text_muted"]};
}}

QPushButton#SecondaryBtn {{
    background-color: #111B2E;
    color: {COLORS["text_primary"]};
    border: 1px solid {COLORS["border"]};
    border-radius: 10px;
    padding: 8px 15px;
    font-size: 13px;
    font-weight: 600;
}}

QPushButton#SecondaryBtn:hover {{
    border: 1px solid {COLORS["neon"]};
    background-color: #15223B;
}}

QPushButton#DangerBtn {{
    background-color: {COLORS["danger_bg"]};
    color: {COLORS["danger"]};
    border: 1px solid rgba(255, 77, 109, 0.45);
    border-radius: 10px;
    padding: 8px 15px;
    font-size: 13px;
    font-weight: 700;
}}

QPushButton#DangerBtn:hover {{
    background-color: #3D1422;
    border: 1px solid {COLORS["danger"]};
}}

QPushButton#FilterBtn {{
    background-color: #0E1525;
    color: {COLORS["text_secondary"]};
    border: 1px solid {COLORS["border"]};
    border-radius: 16px;
    padding: 6px 14px;
    font-size: 12px;
    font-weight: 600;
}}

QPushButton#FilterBtn:hover {{
    color: {COLORS["text_primary"]};
    border: 1px solid rgba(0, 200, 255, 0.5);
}}

QPushButton#FilterBtn:checked {{
    background-color: rgba(0, 200, 255, 0.16);
    color: {COLORS["neon"]};
    border: 1px solid {COLORS["neon"]};
}}

QPushButton#LangBtn {{
    background-color: #0F1A2E;
    color: {COLORS["neon"]};
    border: 1px solid rgba(0, 200, 255, 0.45);
    border-radius: 8px;
    padding: 6px 12px;
    font-size: 12px;
    font-weight: 700;
}}

QPushButton#LangBtn:hover {{
    background-color: rgba(0, 200, 255, 0.16);
}}

QPushButton#CardToggleBtn {{
    background-color: #132038;
    color: {COLORS["text_primary"]};
    border: 1px solid {COLORS["border"]};
    border-radius: 8px;
    padding: 5px 10px;
    font-size: 12px;
    font-weight: 600;
}}

QPushButton#CardToggleBtn:hover {{
    border: 1px solid {COLORS["neon"]};
}}

QPushButton#CardToggleBtn[active="true"] {{
    background-color: rgba(0, 200, 255, 0.18);
    color: {COLORS["neon"]};
    border: 1px solid {COLORS["neon"]};
}}

QLineEdit, QTextEdit, QPlainTextEdit, QComboBox {{
    background-color: {COLORS["bg_input"]};
    border: 1px solid {COLORS["border"]};
    border-radius: 9px;
    padding: 7px 10px;
    font-size: 13px;
    color: {COLORS["text_primary"]};
    selection-background-color: {COLORS["neon_dim"]};
}}

QLineEdit:focus, QTextEdit:focus, QPlainTextEdit:focus, QComboBox:focus {{
    border: 1px solid {COLORS["neon"]};
}}

QComboBox::drop-down {{
    border: none;
    width: 24px;
}}

QComboBox QAbstractItemView {{
    background-color: {COLORS["bg_card"]};
    border: 1px solid {COLORS["border"]};
    selection-background-color: rgba(0, 200, 255, 0.25);
    color: {COLORS["text_primary"]};
}}

QSlider::groove:horizontal {{
    border: none;
    height: 6px;
    background: #17233B;
    border-radius: 3px;
}}

QSlider::sub-page:horizontal {{
    background: {COLORS["neon"]};
    border-radius: 3px;
}}

QSlider::handle:horizontal {{
    background: #FFFFFF;
    border: 2px solid {COLORS["neon"]};
    width: 16px;
    height: 16px;
    margin: -6px 0;
    border-radius: 9px;
}}

QSlider::handle:horizontal:hover {{
    background: {COLORS["neon_hover"]};
}}

QCheckBox {{
    font-size: 13px;
    spacing: 8px;
}}

QCheckBox::indicator {{
    width: 18px;
    height: 18px;
    border-radius: 5px;
    border: 1px solid {COLORS["border"]};
    background-color: {COLORS["bg_input"]};
}}

QCheckBox::indicator:checked {{
    background-color: {COLORS["neon"]};
    border: 1px solid {COLORS["neon"]};
}}

QScrollArea {{
    background-color: transparent;
    border: none;
}}

QScrollBar:vertical {{
    background: transparent;
    width: 8px;
    margin: 2px;
}}

QScrollBar::handle:vertical {{
    background: #1F3152;
    border-radius: 4px;
    min-height: 28px;
}}

QScrollBar::handle:vertical:hover {{
    background: {COLORS["neon_dim"]};
}}

QScrollBar::add-line:vertical, QScrollBar::sub-line:vertical {{
    height: 0px;
}}

QScrollBar:horizontal {{
    background: transparent;
    height: 8px;
}}

QScrollBar::handle:horizontal {{
    background: #1F3152;
    border-radius: 4px;
}}

QToolTip {{
    background-color: #0E1729;
    color: {COLORS["text_primary"]};
    border: 1px solid {COLORS["neon"]};
    padding: 5px 8px;
    border-radius: 6px;
}}

QMessageBox {{
    background-color: {COLORS["bg_card"]};
}}
"""
