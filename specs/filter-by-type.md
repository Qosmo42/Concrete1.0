# Filter the list by type

## Goal

A user can ask for only the items of one type in their list: book, movie, series or game.

## Done when

- [ ] `type=book`, `type=movie`, `type=series` and `type=game` each return only the user's own items of that type.
- [ ] A list request without `type` returns items of all types.
- [ ] One request takes one type. `type=book&type=movie` and `type=book,movie` answer 400.
- [ ] Any other value of `type` answers 400 and names the field `type`. Examples: `type=podcast`, `type=movies`, `type=Book` (letter case matters) and an empty `type=`.
- [ ] `type` works together with the status filter: a returned item matches both.
- [ ] `type` works together with `sort=rating` and `order`.
- [ ] The list is filtered and ordered before it is split into pages.
- [ ] `totalItems` and `totalPages` count only the items that match the filters.
- [ ] Filtering leaves the order as it is: newest first, or by rating when `sort=rating` is given.

## Edge cases

- No item matches: the answer is 200 with `items: []`, `totalItems: 0` and `totalPages: 0`.
- The name of the parameter is misspelled, as in `tpye=book`: it is ignored, as any unknown query parameter is, and the list is not filtered by type.
- A valid type with spaces around it, as in `type=%20book`, answers 400, as it does for `status`.

## Out of scope

- Several types in one request.
- Excluding a type.
- Counts of items per type.
