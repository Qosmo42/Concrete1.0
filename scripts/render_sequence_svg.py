"""Gera uma prévia SVG/PNG do diagrama de sequência PlantUML do ParkFlow."""
from pathlib import Path
import html
import cairosvg

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "docs" / "uml"
participants = [
    (105, "Motorista"),
    (385, "MainWindow"),
    (665, "ParkingService"),
    (945, "ParkingRepository"),
    (1225, "RouteGraph / A*"),
    (1505, "ParkingMapView"),
]
center = {name: x for x, name in participants}
messages = [
    ("Motorista", "MainWindow", "Seleciona vaga no mapa ou informa código", False),
    ("MainWindow", "ParkingService", "Consulta vaga pelo código", False),
    ("ParkingService", "ParkingRepository", "get_spot(code)", False),
    ("ParkingRepository", "ParkingService", "Retorna estado e posição", True),
    ("ParkingService", "MainWindow", "Devolve dados da vaga selecionada", True),
    ("Motorista", "MainWindow", "Confirma o registro do veículo", False),
    ("MainWindow", "ParkingService", "register_car(code)", False),
    ("ParkingService", "ParkingRepository", "Transação: status ocupada + active_parking", False),
    ("ParkingRepository", "ParkingService", "Confirma persistência", True),
    ("ParkingService", "MainWindow", "Retorna veículo registrado", True),
    ("MainWindow", "ParkingMapView", "Atualiza estados dos 94 boxes", False),
    ("Motorista", "MainWindow", "Escolhe acesso, elevador ou vaga como origem", False),
    ("MainWindow", "ParkingService", "find_car_route(origin)", False),
    ("ParkingService", "ParkingRepository", "Consulta carro ativo e arestas", False),
    ("ParkingRepository", "ParkingService", "Retorna destino e rede de pedestres", True),
    ("ParkingService", "RouteGraph / A*", "shortest_path(origem, S_código)", False),
    ("RouteGraph / A*", "ParkingService", "RouteResult: nós, distância, instruções e índices-alvo", True),
    ("ParkingService", "MainWindow", "Retorna instruções + destinos de etapa", True),
    ("MainWindow", "MainWindow", "Converte distância para metros estimados", False),
    ("MainWindow", "ParkingMapView", "Desenha rota e marcador na origem (passo 0)", False),
    ("Motorista", "MainWindow", "Solicita próxima etapa", False),
    ("MainWindow", "MainWindow", "Incrementa progresso por instrução", False),
    ("MainWindow", "ParkingMapView", "Atualiza marcador no nó-alvo da instrução", False),
    ("Motorista", "MainWindow", "Confirma retirada do veículo", False),
    ("MainWindow", "ParkingService", "end_parking()", False),
    ("ParkingService", "ParkingRepository", "Transação: libera vaga e remove active_parking", False),
    ("ParkingRepository", "ParkingService", "Confirma encerramento", True),
    ("ParkingService", "MainWindow", "Retorna código liberado", True),
]
width = 1610
header_h = 142
row_h = 48
height = header_h + len(messages) * row_h + 70
svg = [f'''<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}">
<defs>
 <marker id="arrow" markerWidth="9" markerHeight="7" refX="8" refY="3.5" orient="auto"><path d="M0,0 L9,3.5 L0,7 Z" fill="#41627f"/></marker>
 <marker id="arrowdash" markerWidth="9" markerHeight="7" refX="8" refY="3.5" orient="auto"><path d="M0,0 L9,3.5 L0,7 Z" fill="#7a91a8"/></marker>
</defs>
<rect width="100%" height="100%" fill="#ffffff"/>
<text x="{width/2}" y="38" text-anchor="middle" font-family="Arial" font-size="25" font-weight="bold" fill="#19344d">ParkFlow — Sequência: encontrar meu carro</text>
''']
colors = ["#dcf5e9", "#fff0d4", "#dff3f7", "#dff3f7", "#eee8ff", "#fff0d4"]
for idx, (x, name) in enumerate(participants):
    box_w = 186 if name not in {"ParkingRepository", "RouteGraph / A*"} else 210
    svg.append(f'<rect x="{x-box_w/2}" y="55" width="{box_w}" height="38" rx="8" fill="{colors[idx]}" stroke="#456581" stroke-width="1.5"/>')
    svg.append(f'<text x="{x}" y="79" text-anchor="middle" font-family="Arial" font-size="13" font-weight="bold" fill="#18364f">{html.escape(name)}</text>')
    svg.append(f'<path d="M{x} 94 V{height-35}" stroke="#9aabbb" stroke-width="1.3" stroke-dasharray="6 6"/>')
for i, (source, target, label, dashed) in enumerate(messages):
    y = header_h + i * row_h + 10
    x1, x2 = center[source], center[target]
    dash = 'stroke-dasharray="7 5"' if dashed else ''
    marker = "arrowdash" if dashed else "arrow"
    # Return messages are drawn as dashed reverse-flow arrows, just as in a sequence diagram.
    svg.append(f'<path d="M{x1} {y} L{x2} {y}" fill="none" stroke="#41627f" stroke-width="1.5" {dash} marker-end="url(#{marker})"/>')
    mid = (x1 + x2) / 2
    label_y = y - 7
    svg.append(f'<text x="{mid}" y="{label_y}" text-anchor="middle" font-family="Arial" font-size="11" fill="#344f69">{html.escape(label)}</text>')
    svg.append(f'<text x="35" y="{y+4}" text-anchor="start" font-family="Arial" font-size="10" fill="#8797a8">{i+1:02d}</text>')
svg.append('</svg>')
svg_text = '\n'.join(svg)
svg_path = OUT / 'sequencia-encontrar-carro.svg'
png_path = OUT / 'sequencia-encontrar-carro.png'
svg_path.write_text(svg_text, encoding='utf-8')
cairosvg.svg2png(bytestring=svg_text.encode('utf-8'), write_to=str(png_path), output_width=width, output_height=height)
print(svg_path)
print(png_path)
