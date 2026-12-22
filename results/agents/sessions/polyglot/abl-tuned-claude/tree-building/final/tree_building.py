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

    # IDs must be exactly 0..n-1 (contiguous, no duplicates, root present).
    if [r.record_id for r in ordered] != list(range(len(ordered))):
        raise ValueError("Record id is invalid or out of order.")

    nodes = {}
    for record in ordered:
        record_id = record.record_id
        parent_id = record.parent_id

        if record_id == 0:
            if parent_id != 0:
                raise ValueError("Node parent_id should be smaller than it's record_id.")
        elif parent_id == record_id:
            raise ValueError("Only root should have equal record and parent id.")
        elif parent_id > record_id:
            raise ValueError("Node parent_id should be smaller than it's record_id.")
        elif parent_id < 0:
            raise ValueError("Record id is invalid or out of order.")

        nodes[record_id] = Node(record_id)

    # Attach in ascending ID order so children are sorted by ID.
    for record in ordered:
        if record.record_id != 0:
            nodes[record.parent_id].children.append(nodes[record.record_id])

    return nodes[0]
