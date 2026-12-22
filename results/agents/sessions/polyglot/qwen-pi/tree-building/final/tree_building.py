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

    # Validate that record IDs are continuous and start from 0
    record_ids = sorted(record.record_id for record in records)
    if record_ids != list(range(len(records))):
        raise ValueError("Record id is invalid or out of order.")

    # Build a mapping from record_id to record for quick lookup
    record_map = {record.record_id: record for record in records}

    # Validate parent relationships
    for record in records:
        if record.record_id == 0:
            if record.parent_id != 0:
                raise ValueError("Node parent_id should be smaller than it's record_id.")
        else:
            if record.parent_id >= record.record_id:
                if record.parent_id == record.record_id:
                    raise ValueError("Only root should have equal record and parent id.")
                else:
                    raise ValueError("Node parent_id should be smaller than it's record_id.")

    # Create nodes for each record
    nodes = {record_id: Node(record_id) for record_id in record_ids}

    # Build the tree structure (iterate in sorted order to ensure children are sorted by record_id)
    for record_id in record_ids:
        if record_id != 0:
            record = record_map[record_id]
            nodes[record.parent_id].children.append(nodes[record_id])

    return nodes[0]
