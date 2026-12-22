def proverb(*pieces, qualifier=None):
    if not pieces:
        return []

    result = []
    for i in range(len(pieces) - 1):
        result.append(f"For want of a {pieces[i]} the {pieces[i + 1]} was lost.")

    first_piece = pieces[0]
    if qualifier:
        result.append(f"And all for the want of a {qualifier} {first_piece}.")
    else:
        result.append(f"And all for the want of a {first_piece}.")

    return result
