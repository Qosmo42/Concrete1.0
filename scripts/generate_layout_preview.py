from pathlib import Path
import sys
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from parkflow.domain.map_definition import (
    CANVAS_WIDTH, CANVAS_HEIGHT, LANE_Y, SIDE_AISLE_X, VERTICAL_CONNECTORS,
    REFERENCE_NODES, REFERENCE_LABELS, build_nodes, SPOT_DEFINITIONS, spot_size,
)

parts = [f'''<svg xmlns="http://www.w3.org/2000/svg" width="{CANVAS_WIDTH}" height="{CANVAS_HEIGHT}" viewBox="0 0 {CANVAS_WIDTH} {CANVAS_HEIGHT}">
<rect width="100%" height="100%" fill="#0b1220"/>
<rect x="58" y="88" width="1124" height="666" rx="22" fill="#101b2b" stroke="#43566d" stroke-width="2"/>
<rect x="96" y="98" width="1048" height="18" fill="#18283b"/><rect x="96" y="726" width="1048" height="18" fill="#18283b"/>
<g font-family="Segoe UI, Arial" fill="#8da4bf" font-size="11" font-weight="bold"><text x="620" y="111" text-anchor="middle">ÁREA DE CIRCULAÇÃO DO SHOPPING</text><text x="620" y="741" text-anchor="middle">ACESSO AO SHOPPING</text></g>''']
# Roads
for i, y in enumerate(LANE_Y, start=1):
    parts.append(f'<path d="M80 {y} H1160" stroke="#26384e" stroke-width="36" stroke-linecap="round"/><path d="M80 {y} H1160" stroke="#62758b" stroke-width="1.5" stroke-dasharray="10 8"/>')
    label_x = 300 if i == 5 else 92
    parts.append(f'<text x="{label_x}" y="{y-21}" font-family="Segoe UI,Arial" font-size="10" font-weight="bold" fill="#a9bad0">CORREDOR {i}</text>')
    for x in (395,650,905):
        parts.append(f'<text x="{x}" y="{y-13}" font-family="Segoe UI,Arial" font-size="17" font-weight="bold" fill="#c4d1e0">↔</text>')
for x in VERTICAL_CONNECTORS:
    parts.append(f'<path d="M{x} {LANE_Y[0]} V{LANE_Y[-1]}" stroke="#26384e" stroke-width="23" stroke-linecap="round"/><path d="M{x} {LANE_Y[0]} V{LANE_Y[-1]}" stroke="#62758b" stroke-width="1.3" stroke-dasharray="8 7"/>')
for x in SIDE_AISLE_X.values():
    parts.append(f'<path d="M{x} {min(LANE_Y)} V{max(LANE_Y)}" stroke="#26384e" stroke-width="18" stroke-linecap="round"/><path d="M{x} {min(LANE_Y)} V{max(LANE_Y)}" stroke="#62758b" stroke-width="1.2" stroke-dasharray="7 7"/>')
# Os conectores visuais dos elevadores foram removidos; a ligação de rota
# permanece somente no grafo lógico, sem desenhar ruas até os marcadores.
for x in (170,1070):
    parts.append(f'<path d="M{x} 125 V690" stroke="#354960" stroke-width="3"/>')
# Individual stalls
status_color = {"A01":"#28b889", "B07":"#ef6b73", "C12":"#8b96a8"}
for code, row, index, x, y, _access in SPOT_DEFINITIONS:
    w,h = spot_size(code)
    c = status_color.get(code,"#28b889")
    left, top = x-w/2, y-h/2
    parts.append(f'<g><rect x="{left}" y="{top}" width="{w}" height="{h}" rx="3" fill="{c}55" stroke="{c}" stroke-width="1.5"/>')
    parts.append(f'<text x="{x}" y="{top+12}" text-anchor="middle" font-family="Segoe UI,Arial" font-size="8" font-weight="bold" fill="#f8fbff">{code}</text>')
    letter = "O" if code == "B07" else "B" if code == "C12" else "L"
    parts.append(f'<rect x="{x-6}" y="{top+h-11}" width="12" height="7" rx="2" fill="{c}" stroke="#07111d" stroke-width="0.6"/><text x="{x}" y="{top+h-5.5}" text-anchor="middle" font-family="Segoe UI,Arial" font-size="5.5" font-weight="bold" fill="#07111d">{letter}</text></g>')
# Access points and elevators
nodes = build_nodes()
for key, node_id in REFERENCE_NODES.items():
    node = nodes[node_id]
    if key.startswith("ELEVADOR"):
        parts.append(f'<circle cx="{node.x}" cy="{node.y}" r="15" fill="#0759bd" stroke="#38c6f2" stroke-width="2.6"/><circle cx="{node.x}" cy="{node.y}" r="9" fill="#1688e8" stroke="#c9f1ff" stroke-width="1"/><text x="{node.x}" y="{node.y+4}" text-anchor="middle" font-family="Segoe UI,Arial" font-size="11" font-weight="bold" fill="#fff">↕</text>')
        lx = node.x-42
        parts.append(f'<text x="{lx}" y="{node.y+29}" font-family="Segoe UI,Arial" font-size="10" font-weight="bold" fill="#b7d5ff">{REFERENCE_LABELS[key]}</text>')
    else:
        parts.append(f'<circle cx="{node.x}" cy="{node.y}" r="8" fill="#168a72" stroke="#d3fff2" stroke-width="1.4"/>')
        map_labels = {
            "ENTRADA_NORTE_OESTE": (98, 150, "ENTRADA N/O"),
            "SAIDA_NORTE_LESTE": (1050, 150, "SAÍDA N/L"),
            "ENTRADA_OESTE": (205, 402, "ENTRADA OESTE"),
            "ACESSO_LESTE": (965, 402, "ACESSO LESTE"),
            "SAIDA_SUL_OESTE": (98, 720, "SAÍDA S/O"),
            "ENTRADA_SUL_LESTE": (1050, 720, "ENTRADA S/L"),
        }
        lx, ly, label = map_labels[key]
        parts.append(f'<text x="{lx}" y="{ly}" font-family="Segoe UI,Arial" font-size="10" font-weight="bold" fill="#b7d5ff">{label}</text>')
# Header and legend
parts.append('''<g font-family="Segoe UI,Arial"><text x="48" y="32" fill="#f1f6ff" font-size="17" font-weight="bold">PLANTA DO ESTACIONAMENTO</text><text x="48" y="54" fill="#92a4ba" font-size="11">Vagas individuais, circulação de pedestres e acessos ao shopping.</text><text x="68" y="812" fill="#c9d8ea" font-size="10" font-weight="bold">ESTADO:</text><text x="125" y="812" fill="#45d8a9" font-size="10" font-weight="bold">L · Livre</text><text x="204" y="812" fill="#ff8790" font-size="10" font-weight="bold">O · Ocupada</text><text x="315" y="812" fill="#a6b2c4" font-size="10" font-weight="bold">B · Bloqueada</text></g>''')
parts.append('</svg>')
svg='\n'.join(parts)
out=ROOT/'docs/arquitetura/planta-atual.svg'
out.write_text(svg,encoding='utf-8')
try:
    import cairosvg
    cairosvg.svg2png(bytestring=svg.encode(),write_to=str(ROOT/'docs/arquitetura/planta-atual.png'),output_width=1240,output_height=850)
except Exception as exc:
    print(f"SVG gerado; PNG não exportado: {exc}")
print(out)
