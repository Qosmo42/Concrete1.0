"""CLI for the box office. Example: python box.py tickets.db create tonight 200"""
import argparse
import json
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
    hold = commands.add_parser("hold")
    hold.add_argument("code")
    hold.add_argument("quantity", type=int)
    hold.add_argument("token")
    hold.add_argument("ttl", type=int)
    for name in ("confirm", "cancel"):
        command = commands.add_parser(name)
        command.add_argument("token")
    commands.add_parser("report")
    args = parser.parse_args()
    db = tickets.connect(args.database)
    try:
        if args.cmd == "create":
            tickets.create(db, args.code, args.quantity)
        elif args.cmd == "buy":
            print(tickets.buy(db, args.code, args.quantity))
        elif args.cmd == "available":
            print(tickets.available(db, args.code))
        elif args.cmd == "hold":
            print(tickets.hold(db, args.code, args.quantity, args.token, args.ttl))
        elif args.cmd == "confirm":
            print(tickets.confirm(db, args.token))
        elif args.cmd == "cancel":
            print("true" if tickets.cancel(db, args.token) else "false")
        else:  # report
            print(json.dumps(tickets.report(db)))
    except ValueError as exc:
        print(exc, file=sys.stderr)
        return 2
    finally:
        db.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
