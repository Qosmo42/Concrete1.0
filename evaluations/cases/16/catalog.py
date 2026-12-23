def object_row(accession, exhibit):
    return {"object_id": accession, "exhibit": exhibit}


def dispatch(object_row, ticket, host):
    return {"piece_id": object_row["object_id"], "loan_id": ticket, "host": host}
