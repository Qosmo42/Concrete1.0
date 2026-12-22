class Record:
    def __init__(self, record_id, parent_id):
        self.record_id = record_id
        self.parent_id = parent_id


class Node:
    def __init__(self, node_id):
        self.node_id = node_id
        self.children = []


def BuildTree(records):
    if not records:
        return None

    ordered = sorted(records, key=lambda r: r.record_id)

    # IDs must be exactly 0..n-1 (catches missing, duplicate, negative, out-of-range ids)
    for expected_id, record in enumerate(ordered):
        if record.record_id != expected_id:
            raise ValueError("Record id is invalid or out of order.")

    nodes = [Node(record.record_id) for record in ordered]

    for record in ordered:
        if record.parent_id < 0:
            raise ValueError("Record id is invalid or out of order.")
        if record.parent_id > record.record_id:
            raise ValueError("Node parent_id should be smaller than it's record_id.")
        if record.parent_id == record.record_id and record.record_id != 0:
            raise ValueError("Only root should have equal record and parent id.")

    # Parent ids are < child ids, so parents are already created;
    # iterating in id order keeps children sorted by id.
    for record in ordered:
        if record.record_id != 0:
            nodes[record.parent_id].children.append(nodes[record.record_id])

    return nodes[0]
