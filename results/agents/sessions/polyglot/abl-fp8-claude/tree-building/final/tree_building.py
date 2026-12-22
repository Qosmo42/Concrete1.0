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

    # IDs must be exactly 0..len(records)-1 (covers missing root,
    # duplicates, gaps, and out-of-range ids).
    if [r.record_id for r in records] != list(range(len(records))):
        raise ValueError("Record id is invalid or out of order.")

    nodes = {}
    root = None
    for record in records:
        record_id = record.record_id
        parent_id = record.parent_id

        if record_id != 0 and parent_id == record_id:
            raise ValueError("Only root should have equal record and parent id.")
        if parent_id < 0 or parent_id > record_id or (
            parent_id == record_id and record_id != 0
        ):
            raise ValueError("Node parent_id should be smaller than it's record_id.")
        # Root (0, 0) is the only valid self-parent; any other root
        # parent_id is caught above ( > 0 or < 0 ).

        node = Node(record_id)
        nodes[record_id] = node
        if record_id == 0:
            root = node
        else:
            # parent_id < record_id, so the parent node already exists.
            nodes[parent_id].children.append(node)

    return root
