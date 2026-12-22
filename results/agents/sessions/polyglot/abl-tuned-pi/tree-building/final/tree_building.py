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

    records = sorted(records, key=lambda r: r.record_id)

    # IDs must be exactly 0..len-1 (contiguous, no duplicates/missing)
    for expected_id, record in enumerate(records):
        if record.record_id != expected_id:
            raise ValueError("Record id is invalid or out of order.")

    nodes = {}
    for record in records:
        if record.parent_id > record.record_id:
            raise ValueError("Node parent_id should be smaller than it's record_id.")
        if record.parent_id == record.record_id and record.record_id != 0:
            raise ValueError("Only root should have equal record and parent id.")
        if record.record_id == 0 and record.parent_id != 0:
            raise ValueError("Node parent_id should be smaller than it's record_id.")
        if record.parent_id < 0:
            raise ValueError("Record id is invalid or out of order.")
        nodes[record.record_id] = Node(record.record_id)

    # Attach children in ascending record_id order (records already sorted)
    for record in records:
        if record.record_id != 0:
            nodes[record.parent_id].children.append(nodes[record.record_id])

    return nodes[0]
