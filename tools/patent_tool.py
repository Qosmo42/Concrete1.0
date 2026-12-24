#!/usr/bin/env python3
"""
patent_tool.py — 专利挖掘与交底书全链路工具集（Python 实现，与 tools/patent-tool Go CLI 接口对齐）

子命令：
  convert       将 .docx / .pptx / .doc 批量转换为结构化 Markdown 并抽取嵌入图片
  search-cnipa  分词块调用 CNIPA 公开检索接口（含合规验证码检测与停机门禁）
  merge-search  合并多组检索结果 JSON，按公开号/标题去重并计算关键词命中评分
  build-docx    调用同目录 build_disclosure_docx.py 生成双格式时间戳定稿
  log-iter      追加迭代变更记录至 iteration_log.jsonl 与 iteration_history.md
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import zipfile
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

import docx
import requests


def _safe_slug(name: str) -> str:
    return re.sub(r'[\\/:*?"<>|\s]+', "_", name).strip("_") or "doc"


def convert_docx_to_md(src_path: Path, md_path: Path, img_dir: Path) -> List[str]:
    """Convert .docx to structured Markdown and extract embedded images."""
    img_dir.mkdir(parents=True, exist_ok=True)
    extracted_images: List[str] = []

    # Extract media files from docx zip
    media_map: Dict[str, str] = {}
    with zipfile.ZipFile(src_path, "r") as zf:
        for member in zf.namelist():
            if member.startswith("word/media/") and not member.endswith("/"):
                fname = Path(member).name
                dst = img_dir / fname
                with zf.open(member) as src, open(dst, "wb") as out:
                    shutil.copyfileobj(src, out)
                rel = os.path.relpath(dst, md_path.parent).replace("\\", "/")
                media_map[fname] = rel
                extracted_images.append(str(dst))

    doc = docx.Document(str(src_path))
    lines: List[str] = [f"# {src_path.stem}", ""]

    # Map relationship IDs to extracted media names for inline placement
    rel_to_media: Dict[str, str] = {}
    for rel_id, rel in doc.part.rels.items():
        target = str(getattr(rel, "target_ref", ""))
        if "media/" in target:
            fname = Path(target).name
            if fname in media_map:
                rel_to_media[rel_id] = media_map[fname]

    # Walk body elements in document order (paragraphs + tables)
    from docx.oxml.ns import qn

    body = doc.element.body
    para_map = {p._p: p for p in doc.paragraphs}
    table_map = {t._tbl: t for t in doc.tables}

    for child in body:
        if child in para_map:
            p = para_map[child]
            text = p.text.strip()
            style_name = (p.style.name if p.style else "").lower()
            if text:
                if "heading 1" in style_name or "标题 1" in style_name:
                    lines.append(f"## {text}")
                elif "heading 2" in style_name or "标题 2" in style_name:
                    lines.append(f"### {text}")
                elif "heading 3" in style_name or "标题 3" in style_name:
                    lines.append(f"#### {text}")
                else:
                    lines.append(text)
                lines.append("")

            # Check embedded drawings/blips in paragraph XML
            for blip in child.iter(qn("a:blip")):
                rid = blip.get(qn("r:embed"))
                if rid and rid in rel_to_media:
                    lines.append(f"![{Path(rel_to_media[rid]).stem}]({rel_to_media[rid]})")
                    lines.append("")
        elif child in table_map:
            tbl = table_map[child]
            rows = []
            for r in tbl.rows:
                rows.append([c.text.replace("\n", " ").strip() for c in r.cells])
            if rows:
                col_cnt = max(len(r) for r in rows)
                header = rows[0] + [""] * (col_cnt - len(rows[0]))
                lines.append("| " + " | ".join(header) + " |")
                lines.append("| " + " | ".join(["---"] * col_cnt) + " |")
                for row in rows[1:]:
                    padded = row + [""] * (col_cnt - len(row))
                    lines.append("| " + " | ".join(padded) + " |")
                lines.append("")

    md_path.parent.mkdir(parents=True, exist_ok=True)
    md_path.write_text("\n".join(lines), encoding="utf-8")
    return extracted_images


def convert_pptx_to_md(src_path: Path, md_path: Path, img_dir: Path) -> List[str]:
    """Convert .pptx (via OOXML zip parsing) to Markdown and extract embedded images."""
    import xml.etree.ElementTree as ET

    img_dir.mkdir(parents=True, exist_ok=True)
    extracted_images: List[str] = []
    lines: List[str] = [f"# {src_path.stem}", ""]

    with zipfile.ZipFile(src_path, "r") as zf:
        for member in sorted(zf.namelist()):
            if member.startswith("ppt/media/") and not member.endswith("/"):
                dst = img_dir / Path(member).name
                with zf.open(member) as src, open(dst, "wb") as out:
                    shutil.copyfileobj(src, out)
                extracted_images.append(str(dst))

        slide_files = sorted(
            [n for n in zf.namelist() if re.match(r"ppt/slides/slide\d+\.xml$", n)],
            key=lambda s: int(re.search(r"slide(\d+)\.xml", s).group(1)),
        )
        for sname in slide_files:
            slide_num = re.search(r"slide(\d+)\.xml", sname).group(1)
            lines.append(f"## Slide {slide_num}")
            lines.append("")
            root = ET.fromstring(zf.read(sname))
            for p_elem in root.iter():
                if p_elem.tag.endswith("}p"):
                    texts = [t.text for t in p_elem.iter() if t.tag.endswith("}t") and t.text]
                    para_txt = "".join(texts).strip()
                    if para_txt:
                        lines.append(para_txt)
                        lines.append("")

    md_path.parent.mkdir(parents=True, exist_ok=True)
    md_path.write_text("\n".join(lines), encoding="utf-8")
    return extracted_images


def convert_doc_via_word_com(src_path: Path, temp_docx: Path) -> bool:
    """Convert legacy .doc to .docx on Windows via Word COM when available."""
    try:
        import win32com.client  # type: ignore

        word = win32com.client.Dispatch("Word.Application")
        word.Visible = False
        doc_com = word.Documents.Open(str(src_path.resolve()), ReadOnly=True)
        doc_com.SaveAs2(str(temp_docx.resolve()), FileFormat=16)
        doc_com.Close(False)
        word.Quit()
        return temp_docx.exists()
    except Exception:
        return False


def cmd_convert(args: argparse.Namespace) -> int:
    in_path = Path(args.input)
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    img_root = out_dir / "images"
    img_root.mkdir(parents=True, exist_ok=True)

    targets: List[Path] = []
    if in_path.is_dir():
        for ext in ("*.docx", "*.pptx", "*.doc"):
            targets.extend(sorted(in_path.rglob(ext)))
    elif in_path.is_file():
        targets.append(in_path)
    else:
        print(f"Input not found: {in_path}", file=sys.stderr)
        return 1

    manifest: List[Dict[str, Any]] = []
    for src in targets:
        if src.name.startswith("~$"):
            continue
        slug = _safe_slug(src.stem)
        md_path = out_dir / f"{slug}.md"
        sub_img = img_root / slug
        ext = src.suffix.lower()

        imgs: List[str] = []
        if ext == ".docx":
            imgs = convert_docx_to_md(src, md_path, sub_img)
        elif ext == ".pptx":
            imgs = convert_pptx_to_md(src, md_path, sub_img)
        elif ext == ".doc":
            tmp_docx = out_dir / f"_tmp_{slug}.docx"
            if convert_doc_via_word_com(src, tmp_docx):
                imgs = convert_docx_to_md(tmp_docx, md_path, sub_img)
                tmp_docx.unlink(missing_ok=True)
            else:
                print(f"Warning: cannot convert legacy .doc without Word COM: {src}", file=sys.stderr)
                continue

        manifest.append(
            {
                "source_file": str(src),
                "markdown_file": str(md_path),
                "image_count": len(imgs),
                "images": imgs,
            }
        )

    manifest_path = out_dir / "convert_manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Converted {len(manifest)} file(s) -> {out_dir}")
    return 0


def _merge_records(records: List[Dict[str, Any]], query_chunks: Optional[List[str]] = None) -> List[Dict[str, Any]]:
    merged: Dict[str, Dict[str, Any]] = {}
    for rec in records:
        pub = str(rec.get("publication_number", "")).strip().upper()
        title = str(rec.get("title", "")).strip()
        if pub:
            key = pub
        else:
            norm = re.sub(r"\s+", "", title.lower())
            key = "TITLE_" + hashlib.sha256(norm.encode("utf-8")).hexdigest()[:12]

        if key not in merged:
            item = dict(rec)
            item.setdefault("matched_chunks", [])
            item["score"] = int(item.get("score") or 1)
            merged[key] = item
        else:
            existing = merged[key]
            existing["score"] += 1
            for ch in rec.get("matched_chunks", []):
                if ch not in existing["matched_chunks"]:
                    existing["matched_chunks"].append(ch)
            for k, v in rec.items():
                if v and not existing.get(k):
                    existing[k] = v

    if query_chunks:
        for item in merged.values():
            blob = " ".join(
                [
                    str(item.get("title", "")),
                    str(item.get("abstract", "")),
                ]
            ).lower()
            hits = sum(1 for c in query_chunks if any(tok.lower() in blob for tok in re.split(r"[\s+,+]+", c) if len(tok) > 1))
            item["score"] += hits

    result = sorted(merged.values(), key=lambda x: x.get("score", 0), reverse=True)
    return result


def cmd_search_cnipa(args: argparse.Namespace) -> int:
    if args.queries_file:
        chunks = json.loads(Path(args.queries_file).read_text(encoding="utf-8-sig"))
        if not isinstance(chunks, list):
            print("--queries-file must contain a JSON array of query strings", file=sys.stderr)
            return 1
    elif args.query:
        chunks = [q.strip() for q in args.query.split(";") if q.strip()]
    else:
        print("Either --queries-file or --query is required", file=sys.stderr)
        return 1

    records: List[Dict[str, Any]] = []
    status = "OK"
    gate_reason = ""

    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) PatentDisclosureResearch/1.0",
        "Accept": "application/json, text/html;q=0.9",
    }

    for chunk in chunks:
        try:
            resp = requests.get(
                "https://epub.cnipa.gov.cn/Search",
                params={"strWhere": chunk},
                headers=headers,
                timeout=10,
            )
            body_low = resp.text[:8192].lower()
            if resp.status_code in (403, 429) or any(
                marker in body_low for marker in ("captcha", "验证码", "人机验证", "滑块", "waf")
            ):
                status = "GATE_DETECTED"
                gate_reason = f"CNIPA endpoint returned status={resp.status_code} or anti-bot/captcha gate; stopped per compliance policy."
                break
        except requests.RequestException as exc:
            status = "NETWORK_OR_SPA_UNAVAILABLE"
            gate_reason = f"Direct CNIPA HTTP query did not return machine-readable results ({exc}); use search_web + merge-search."

    if not records and status == "OK":
        status = "SPA_RENDERED_OR_EMPTY"
        gate_reason = (
            "epub.cnipa.gov.cn 是单页面前端渲染站点且无免鉴权公开 API；"
            "请按 Step 5 合规流程使用 search_web 分词块检索后调用 merge-search 合并去重。"
        )

    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "status": status,
        "reason": gate_reason,
        "chunks": chunks,
        "count": len(records),
        "records": _merge_records(records, chunks),
        "searched_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
    }
    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(payload, ensure_ascii=False, indent=2))
    return 0


def cmd_merge_search(args: argparse.Namespace) -> int:
    all_records: List[Dict[str, Any]] = []
    for raw_path in args.inputs.split(","):
        p = Path(raw_path.strip())
        if not p.exists():
            continue
        data = json.loads(p.read_text(encoding="utf-8-sig"))
        if isinstance(data, dict) and "records" in data:
            all_records.extend(data["records"])
        elif isinstance(data, list):
            all_records.extend(data)

    chunks = None
    if args.queries_file and Path(args.queries_file).exists():
        chunks = json.loads(Path(args.queries_file).read_text(encoding="utf-8-sig"))

    merged = _merge_records(all_records, chunks)
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "status": "MERGED",
        "count": len(merged),
        "records": merged,
        "merged_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
    }
    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Merged {len(merged)} unique patent records -> {out_path}")
    return 0


def cmd_build_docx(args: argparse.Namespace) -> int:
    builder = Path(__file__).resolve().parent / "build_disclosure_docx.py"
    cmd = [
        sys.executable,
        str(builder),
        "--md",
        args.md,
        "--out-dir",
        args.out_dir,
        "--case-name",
        args.case_name,
    ]
    if args.inventor:
        cmd.extend(["--inventor", args.inventor])
    return subprocess.call(cmd)


def cmd_log_iter(args: argparse.Namespace) -> int:
    log_dir = Path(args.log_dir)
    log_dir.mkdir(parents=True, exist_ok=True)
    sections = [s.strip() for s in args.sections.split(",") if s.strip()] if args.sections else []
    entry = {
        "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "action": args.action,
        "base_version": args.base or "",
        "new_version": args.new,
        "summary": args.summary,
        "affected_sections": sections,
    }
    jsonl_path = log_dir / "iteration_log.jsonl"
    with open(jsonl_path, "a", encoding="utf-8") as f:
        f.write(json.dumps(entry, ensure_ascii=False) + "\n")

    hist_md = log_dir / "iteration_history.md"
    if not hist_md.exists():
        hist_md.write_text("# 交底书迭代历史记录\n\n| 时间 | 类型 | 基线版本 | 新版本 | 变更摘要 | 涉及章节 |\n| :--- | :--- | :--- | :--- | :--- | :--- |\n", encoding="utf-8")
    with open(hist_md, "a", encoding="utf-8") as f:
        sec_str = ", ".join(sections) if sections else "全局"
        f.write(f"| {entry['timestamp']} | {entry['action']} | {entry['base_version'] or '-'} | {entry['new_version']} | {entry['summary']} | {sec_str} |\n")

    print(f"Logged iteration [{args.action}] -> {jsonl_path}")
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Patent disclosure workflow CLI tool")
    sub = parser.add_subparsers(dest="command", required=True)

    p_conv = sub.add_parser("convert", help="Convert .docx/.pptx/.doc to Markdown + images")
    p_conv.add_argument("--input", required=True, help="File or directory path")
    p_conv.add_argument("--out-dir", default="_patent_work/converted", help="Output directory")
    p_conv.set_defaults(func=cmd_convert)

    p_search = sub.add_parser("search-cnipa", help="Search CNIPA with keyword chunks")
    p_search.add_argument("--queries-file", help="JSON array of keyword chunks")
    p_search.add_argument("--query", help="Semicolon-separated query chunks")
    p_search.add_argument("--out", default="_patent_work/prior_art_merged.json", help="Output JSON")
    p_search.set_defaults(func=cmd_search_cnipa)

    p_merge = sub.add_parser("merge-search", help="Deduplicate & merge search results JSON")
    p_merge.add_argument("--inputs", required=True, help="Comma-separated JSON input paths")
    p_merge.add_argument("--queries-file", help="Optional query chunks JSON for scoring")
    p_merge.add_argument("--out", default="_patent_work/prior_art_merged.json", help="Output JSON")
    p_merge.set_defaults(func=cmd_merge_search)

    p_docx = sub.add_parser("build-docx", help="Build timestamped .md + .docx disclosure")
    p_docx.add_argument("--md", required=True, help="Input Markdown file")
    p_docx.add_argument("--out-dir", required=True, help="Final delivery directory")
    p_docx.add_argument("--case-name", required=True, help="Case short name for timestamp naming")
    p_docx.add_argument("--inventor", default="", help="Optional inventor / org header note")
    p_docx.set_defaults(func=cmd_build_docx)

    p_iter = sub.add_parser("log-iter", help="Record iteration log")
    p_iter.add_argument("--log-dir", default="_patent_work", help="Directory for iteration logs")
    p_iter.add_argument("--action", required=True, choices=["init", "merge", "correct"], help="Action type")
    p_iter.add_argument("--base", default="", help="Base version filename")
    p_iter.add_argument("--new", required=True, help="New version filename")
    p_iter.add_argument("--summary", required=True, help="Change summary")
    p_iter.add_argument("--sections", default="", help="Comma-separated affected sections")
    p_iter.set_defaults(func=cmd_log_iter)

    return parser


def main() -> int:
    parser = build_parser()
    args = parser.parse_args()
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
