"""Teenage Engineering / Braun 감성의 순수 2D 플랫 BlockTube macOS 앱 아이콘(.icns) 생성기."""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

from PySide6.QtCore import QPointF, QRectF, Qt
from PySide6.QtGui import (
    QColor,
    QGuiApplication,
    QImage,
    QPainter,
    QPainterPath,
    QPen,
    QPolygonF,
)


def render_icon(size: int) -> QImage:
    img = QImage(size, size, QImage.Format.Format_ARGB32)
    img.fill(Qt.GlobalColor.transparent)

    p = QPainter(img)
    p.setRenderHint(QPainter.RenderHint.Antialiasing, True)

    s = float(size)
    margin = s * 0.08
    rect = QRectF(margin, margin, s - 2 * margin, s - 2 * margin)
    radius = s * 0.18

    # 1. 순수 2D 플랫 딥 차콜 배경 (그라데이션 없음)
    bg_path = QPainterPath()
    bg_path.addRoundedRect(rect, radius, radius)
    p.fillPath(bg_path, QColor("#121212"))

    # 2. 선명한 2D 플랫 보더
    stroke_w = max(1.5, s * 0.022)
    p.setPen(QPen(QColor("#333333"), stroke_w))
    p.drawPath(bg_path)

    # 3. 2D 플랫 그리드/인셋 프레임 (Braun / TE 스타일)
    inset = s * 0.16
    inner_frame = QRectF(inset, inset, s - 2 * inset, s - 2 * inset)
    frame_path = QPainterPath()
    frame_path.addRoundedRect(inner_frame, s * 0.10, s * 0.10)
    p.fillPath(frame_path, QColor("#1E1E1E"))
    p.setPen(QPen(QColor("#2E2E2E"), max(1.0, s * 0.012)))
    p.drawPath(frame_path)

    # 4. 중앙 시그널 오렌지 2D 플랫 플레이 블록 (그림자/그라데이션 없는 솔리드)
    block_w = s * 0.44
    block_h = s * 0.30
    block_rect = QRectF((s - block_w) / 2, (s - block_h) / 2 - s * 0.015, block_w, block_h)
    block_path = QPainterPath()
    block_path.addRoundedRect(block_rect, s * 0.055, s * 0.055)
    p.fillPath(block_path, QColor("#FF5A1F"))

    # 5. 중앙 2D 플랫 화이트 플레이 심볼 (날카롭고 기하학적인 삼각형)
    cx = s * 0.512
    cy = block_rect.center().y()
    tri_r = s * 0.088
    triangle = QPolygonF([
        QPointF(cx - tri_r * 0.72, cy - tri_r * 0.88),
        QPointF(cx - tri_r * 0.72, cy + tri_r * 0.88),
        QPointF(cx + tri_r * 0.96, cy),
    ])
    p.setPen(Qt.PenStyle.NoPen)
    p.setBrush(QColor("#F2F2F2"))
    p.drawPolygon(triangle)

    # 6. 하단 2D 플랫 타임라인 바 디테일
    bar_w = block_w
    bar_h = max(2.0, s * 0.024)
    bar_x = (s - bar_w) / 2
    bar_y = block_rect.bottom() + s * 0.055
    p.setBrush(QColor("#333333"))
    p.drawRoundedRect(QRectF(bar_x, bar_y, bar_w, bar_h), bar_h / 2, bar_h / 2)
    p.setBrush(QColor("#FF5A1F"))
    p.drawRoundedRect(QRectF(bar_x, bar_y, bar_w * 0.42, bar_h), bar_h / 2, bar_h / 2)

    # 7. 좌상단 2D 플랫 상태 도트
    dot_r = max(2.0, s * 0.026)
    p.setBrush(QColor("#30D158"))
    p.drawEllipse(QPointF(inset + s * 0.055, inset + s * 0.055), dot_r, dot_r)

    p.end()
    return img


def main() -> int:
    app = QGuiApplication(sys.argv)
    out_dir = Path(__file__).resolve().parent / "assets"
    iconset = out_dir / "BlockTube.iconset"
    iconset.mkdir(parents=True, exist_ok=True)

    sizes = [16, 32, 128, 256, 512]
    for sz in sizes:
        render_icon(sz).save(str(iconset / f"icon_{sz}x{sz}.png"))
        render_icon(sz * 2).save(str(iconset / f"icon_{sz}x{sz}@2x.png"))

    icns_path = out_dir / "BlockTube.icns"
    subprocess.run(["iconutil", "-c", "icns", str(iconset), "-o", str(icns_path)], check=True)
    print(f"Generated: {icns_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
