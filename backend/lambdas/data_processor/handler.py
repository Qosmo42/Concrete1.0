from shared.queues import batch
from shared.records import fail
from shared.pipeline import process


def lambda_handler(event, context):
    return batch(event, process, fail)
