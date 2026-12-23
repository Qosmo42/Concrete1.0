from shared.queues import batch
from shared.mail import fail
from shared.mail import notify


def lambda_handler(event, context):
    return batch(event, notify, fail)
