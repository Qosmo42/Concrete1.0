"""CLI script for staged handbook parsing, ingestion, promotion, and status checks."""

from __future__ import annotations

import argparse
import json

from hr_assistant.rag import get_ingestion_status, ingest_handbook, parse_handbook, rollback_collection


def main() -> int:
    parser = argparse.ArgumentParser(description="Manage Deccan HR Handbook ChromaDB ingestion")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("status", help="Show local vector store and active collection status")
    sub.add_parser("parse", help="Parse and validate handbook PDF chunks without calling OpenAI")
    ingest_cmd = sub.add_parser("ingest", help="Stage, validate, and optionally promote handbook embeddings")
    ingest_cmd.add_argument("--no-promote", action="store_true", help="Build staging collection without promoting")
    rb_cmd = sub.add_parser("rollback", help="Roll back active collection pointer to previous backup")
    rb_cmd.add_argument("--target", default=None, help="Explicit backup collection name")

    args = parser.parse_args()
    if args.command == "status":
        print(json.dumps(get_ingestion_status(), indent=2))
        return 0
    if args.command == "parse":
        parsed = parse_handbook()
        print(
            json.dumps(
                {
                    "pages_processed": parsed.pages_processed,
                    "pages_with_text": parsed.pages_with_text,
                    "empty_pages": list(parsed.empty_pages),
                    "total_chunks": len(parsed.chunks),
                    "chunks_by_tier": parsed.chunks_by_tier,
                    "policy_ids_detected_count": len(parsed.policy_ids_detected),
                    "invalid_metadata_count": parsed.invalid_metadata_count,
                },
                indent=2,
            )
        )
        return 0
    if args.command == "ingest":
        report = ingest_handbook(promote=not args.no_promote)
        print(json.dumps(report.to_dict(), indent=2))
        return 0
    if args.command == "rollback":
        restored = rollback_collection(target_collection=args.target)
        print(json.dumps({"active_collection": restored}, indent=2))
        return 0
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
