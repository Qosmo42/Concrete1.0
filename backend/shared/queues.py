import queue, json, os, logging
from .config import local, client, ident

LOCAL = queue.Queue()


def send(channel, u, d, r, part=0):
    msg = dict(u=u, d=d, r=r, part=part)
    if local():
        LOCAL.put((channel, msg))
    else:
        client("sqs").send_message(
            QueueUrl=os.environ[channel + "_QUEUE_URL"], MessageBody=json.dumps(msg)
        )


def batch(event, fn, terminal):
    errors = []
    for rec in event["Records"]:
        valid = False
        try:
            msg = json.loads(rec["body"])
            for k in ("u", "d", "r"):
                ident(msg[k])
            valid = True
            fn(**msg)
        except Exception as exc:
            log = dict(stage=fn.__name__, error=type(exc).__name__, message_id=rec["messageId"])
            if valid and int(rec.get("attributes", {}).get("ApproximateReceiveCount", "1")) >= 3:
                try:
                    terminal(**msg)
                except Exception as final:
                    log["terminal_error"] = type(final).__name__
            logging.error(json.dumps(log))
            errors.append({"itemIdentifier": rec["messageId"]})
    return {"batchItemFailures": errors}
