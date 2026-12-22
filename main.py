from __future__ import annotations

import argparse
from pathlib import Path

from assembler import assemble_chain, expected_assembled_length, validate_chain
from graph import build_graph
from loader import load_fragments_from_file, load_fragments_from_lines
from solver import PuzzleSolver


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Розв'язувач цифрового пазла з 6-значних фрагментів."
    )
    parser.add_argument(
        "input_file",
        nargs="?",
        type=Path,
        help="Шлях до .txt файлу з фрагментами (по одному на рядок).",
    )
    parser.add_argument(
        "--time-limit",
        type=float,
        default=3.0,
        help="Ліміт часу пошуку в секундах (за замовчуванням: 3.0).",
    )
    parser.add_argument(
        "--max-starts",
        type=int,
        default=30,
        help="Максимум стартових вершин для перевірки (за замовчуванням: 30).",
    )
    parser.add_argument(
        "--max-nodes",
        type=int,
        default=250_000,
        help="Ліміт вершин у DFS/backtracking (за замовчуванням: 250000).",
    )
    parser.add_argument(
        "--non-strict",
        action="store_true",
        help="Пропускати некоректні рядки замість помилки.",
    )
    parser.add_argument(
        "--beam-width",
        type=int,
        default=400,
        help="Ширина променя для Beam Search (за замовчуванням: 400).",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    strict = not args.non_strict

    input_path = args.input_file
    if input_path is not None and not input_path.exists():
        fallback = Path(__file__).resolve().parent / input_path.name
        if fallback.exists():
            input_path = fallback

    if input_path is not None:
        fragments = load_fragments_from_file(input_path, strict=strict)
    else:
        # Запасний приклад із умови задачі, якщо файл не передано.
        sample = ["608017", "248460", "962282", "994725", "177092"]
        fragments = load_fragments_from_lines(sample, strict=strict)

    puzzle_graph = build_graph(fragments)
    stats = puzzle_graph.stats

    print(f"Фрагментів завантажено: {stats.edge_count}")
    print(f"Унікальних фрагментів за текстом: {len({f.raw for f in fragments})}")
    print(f"Унікальних 2-цифрових вершин: {stats.node_count}")
    print("Топ-5 дисбалансів (node: in/out, out-in):")
    for node, in_deg, out_deg, imb in puzzle_graph.top_imbalances(limit=5):
        print(f"  {node}: {in_deg}/{out_deg} ({imb:+d})")
    comp_count, max_comp_edges, min_extra_trails = puzzle_graph.component_summary()
    print(
        f"Слабких компонент: {comp_count} | "
        f"Макс. ребер у компоненті: {max_comp_edges} | "
        f"Оцінка зайвих стартів за балансом: {min_extra_trails}"
    )

    solver = PuzzleSolver(
        puzzle_graph,
        time_limit_sec=args.time_limit,
        max_starts=args.max_starts,
        beam_width=args.beam_width,
        max_backtrack_nodes=args.max_nodes,
    )
    result = solver.solve()

    report = validate_chain(result.path)
    expected_len = expected_assembled_length(result.path)

    print("\n--- Результат ---")
    print(f"Використано фрагментів: {result.used_count}/{result.total_fragments} ({result.coverage:.1%})")
    print(f"Довжина рядка: {len(result.chain)} (очікувано: {expected_len})")
    print(f"Час виконання: {result.elapsed_sec:.4f} с")
    print(f"Вузлів у DFS: {result.visited_nodes} | Ліміт досягнуто: {result.hit_limit}")
    print(f"Валідність: {'OK' if report.is_valid else 'FAIL'}")
    if not report.is_valid:
        for err in report.errors:
            print(f"  [ERROR] {err}")

    print(f"Ланцюжок: {result.chain}")


if __name__ == "__main__":
    main()