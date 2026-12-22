from __future__ import annotations

from .models import AccentPalette, FontSizeScale

# Teenage Engineering / Braun 감성의 2D 플랫 미니멀 다크 컬러 팔레트 (Android Color.kt 동일)
DEEP_CHARCOAL = "#121212"
SURFACE_DARK = "#1E1E1E"
SURFACE_ELEVATED = "#262626"
BORDER_SUBTLE = "#333333"
BORDER_ACTIVE = "#4A4A4A"

TEXT_PRIMARY = "#F2F2F2"
TEXT_SECONDARY = "#9E9E9E"
TEXT_MUTED = "#6E6E6E"

STATUS_SUCCESS = "#30D158"
STATUS_WARNING = "#FFD60A"
STATUS_ERROR = "#FF453A"


def build_stylesheet(accent: AccentPalette, font_scale: FontSizeScale) -> str:
    """BlockTube 2D 플랫 다크 QSS 스타일시트를 생성합니다."""
    m = font_scale.multiplier
    fs_xs = int(round(11 * m))
    fs_sm = int(round(12 * m))
    fs_md = int(round(13 * m))
    fs_lg = int(round(15 * m))
    fs_xl = int(round(18 * m))

    primary = accent.primary
    container = accent.container

    return f"""
    QMainWindow, QDialog, QWidget {{
        background-color: {DEEP_CHARCOAL};
        color: {TEXT_PRIMARY};
        font-family: "Apple SD Gothic Neo", "Helvetica Neue", sans-serif;
        font-size: {fs_md}px;
    }}

    QFrame#TopBar, QFrame#SubBar, QFrame#MiniPlayerBar, QFrame#BottomBar {{
        background-color: {SURFACE_DARK};
        border: none;
    }}

    QFrame#TopBar {{
        border-bottom: 1px solid {BORDER_SUBTLE};
    }}

    QFrame#SubBar {{
        border-bottom: 1px solid {BORDER_SUBTLE};
    }}

    QFrame#MiniPlayerBar {{
        border-top: 1px solid {BORDER_SUBTLE};
    }}

    QFrame#Card {{
        background-color: {SURFACE_DARK};
        border: 1px solid {BORDER_SUBTLE};
        border-radius: 6px;
    }}
    QFrame#Card:hover {{
        background-color: {SURFACE_ELEVATED};
        border: 1px solid {primary};
    }}

    QFrame#FlatPanel {{
        background-color: {SURFACE_DARK};
        border: 1px solid {BORDER_SUBTLE};
        border-radius: 6px;
    }}

    QFrame#FlatSubPanel {{
        background-color: {DEEP_CHARCOAL};
        border: 1px solid {BORDER_SUBTLE};
        border-radius: 5px;
    }}

    QPushButton {{
        background-color: {SURFACE_ELEVATED};
        color: {TEXT_PRIMARY};
        border: 1px solid {BORDER_SUBTLE};
        border-radius: 4px;
        padding: 5px 10px;
        font-size: {fs_sm}px;
        font-weight: 500;
    }}
    QPushButton:hover {{
        border-color: {BORDER_ACTIVE};
        background-color: #2E2E2E;
    }}
    QPushButton:pressed {{
        background-color: {container};
        border-color: {primary};
    }}

    QPushButton[pill="true"] {{
        background-color: {DEEP_CHARCOAL};
        color: {TEXT_SECONDARY};
        border: 1px solid {BORDER_SUBTLE};
        border-radius: 4px;
        padding: 4px 10px;
        font-size: {fs_sm}px;
    }}
    QPushButton[pill="true"]:hover {{
        color: {TEXT_PRIMARY};
        border-color: {BORDER_ACTIVE};
    }}
    QPushButton[pill="true"][active="true"] {{
        background-color: {primary};
        color: #FFFFFF;
        border: 1px solid {primary};
        font-weight: 600;
    }}

    QPushButton[accent="true"] {{
        background-color: {primary};
        color: #FFFFFF;
        border: 1px solid {primary};
        font-weight: 600;
    }}
    QPushButton[accent="true"]:hover {{
        background-color: {primary};
        border-color: #FFFFFF;
    }}

    QPushButton[chip="true"] {{
        background-color: {SURFACE_DARK};
        color: {TEXT_SECONDARY};
        border: 1px solid {BORDER_SUBTLE};
        border-radius: 4px;
        padding: 4px 9px;
        font-size: {fs_xs}px;
    }}
    QPushButton[chip="true"]:hover {{
        color: {TEXT_PRIMARY};
        border-color: {BORDER_ACTIVE};
    }}
    QPushButton[chip="true"][active="true"] {{
        background-color: {container};
        color: {primary};
        border: 1px solid {primary};
        font-weight: 600;
    }}

    QLineEdit {{
        background-color: {DEEP_CHARCOAL};
        color: {TEXT_PRIMARY};
        border: 1px solid {BORDER_SUBTLE};
        border-radius: 4px;
        padding: 6px 10px;
        font-size: {fs_md}px;
        selection-background-color: {primary};
    }}
    QLineEdit:focus {{
        border: 1px solid {primary};
    }}

    QLabel[role="title"] {{
        color: {TEXT_PRIMARY};
        font-size: {fs_lg}px;
        font-weight: 600;
    }}
    QLabel[role="videoTitle"] {{
        color: {TEXT_PRIMARY};
        font-size: {fs_xl}px;
        font-weight: 700;
    }}
    QLabel[role="cardTitle"] {{
        color: {TEXT_PRIMARY};
        font-size: {fs_md}px;
        font-weight: 600;
    }}
    QLabel[role="secondary"] {{
        color: {TEXT_SECONDARY};
        font-size: {fs_sm}px;
    }}
    QLabel[role="muted"] {{
        color: {TEXT_MUTED};
        font-size: {fs_xs}px;
    }}
    QLabel[role="accent"] {{
        color: {primary};
        font-size: {fs_sm}px;
        font-weight: 600;
    }}
    QLabel[role="badge"] {{
        background-color: rgba(0, 0, 0, 210);
        color: #FFFFFF;
        border-radius: 3px;
        padding: 2px 5px;
        font-size: {fs_xs}px;
        font-weight: 600;
    }}
    QLabel#OsdBadge {{
        background-color: rgba(30, 30, 30, 242);
        color: {TEXT_PRIMARY};
        border: 1px solid {primary};
        border-radius: 4px;
        padding: 6px 14px;
        font-size: {fs_md}px;
        font-weight: 600;
    }}
    QLabel#AdBlockBadge {{
        background-color: {DEEP_CHARCOAL};
        color: {STATUS_SUCCESS};
        border: 1px solid {BORDER_SUBTLE};
        border-radius: 3px;
        padding: 2px 6px;
        font-size: {fs_xs}px;
        font-weight: 600;
    }}

    QScrollArea {{
        border: none;
        background-color: {DEEP_CHARCOAL};
    }}
    QScrollBar:vertical {{
        background: {DEEP_CHARCOAL};
        width: 8px;
        margin: 0px;
    }}
    QScrollBar::handle:vertical {{
        background: {BORDER_SUBTLE};
        min-height: 30px;
        border-radius: 4px;
    }}
    QScrollBar::handle:vertical:hover {{
        background: {BORDER_ACTIVE};
    }}
    QScrollBar::add-line:vertical, QScrollBar::sub-line:vertical {{
        height: 0px;
    }}
    QScrollBar:horizontal {{
        background: {DEEP_CHARCOAL};
        height: 6px;
    }}
    QScrollBar::handle:horizontal {{
        background: {BORDER_SUBTLE};
        border-radius: 3px;
    }}
    QScrollBar::add-line:horizontal, QScrollBar::sub-line:horizontal {{
        width: 0px;
    }}

    QSlider::groove:horizontal {{
        border: none;
        height: 4px;
        background: {BORDER_SUBTLE};
        border-radius: 2px;
    }}
    QSlider::sub-page:horizontal {{
        background: {primary};
        border-radius: 2px;
    }}
    QSlider::handle:horizontal {{
        background: #FFFFFF;
        border: 2px solid {primary};
        width: 12px;
        height: 12px;
        margin: -5px 0;
        border-radius: 7px;
    }}

    QTextBrowser {{
        background-color: {SURFACE_DARK};
        color: {TEXT_SECONDARY};
        border: 1px solid {BORDER_SUBTLE};
        border-radius: 4px;
        padding: 8px;
        font-size: {fs_sm}px;
    }}
    """
