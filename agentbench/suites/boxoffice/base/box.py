"""CLI for the box office. Example: python box.py tickets.db create tonight 200"""
import argparse
import sys
import tickets


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("database")
    commands = parser.add_subparsers(dest="cmd", required=True)
    for name in ("create", "available", "buy"):
        command = commands.add_parser(name)
        command.add_argument("code")
        if name != "available":
            command.add_argument("quantity", type=int)
    args = parser.parse_args()
    db = tickets.connect(args.database)
    try:
        if args.cmd == "create":
            tickets.create(db, args.code, args.quantity)
        elif args.cmd == "buy":
            print(tickets.buy(db, args.code, args.quantity))
        else:
            print(tickets.available(db, args.code))
    except ValueError as exc:
        print(exc, file=sys.stderr)
        return 2
    finally:
        db.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
