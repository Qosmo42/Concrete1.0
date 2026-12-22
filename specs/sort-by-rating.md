# Sort the list by rating

## Goal

A user can ask for their list ordered by rating, highest or lowest first. Without that request the list stays newest first.

## Done when

- [ ] A list request that does not ask for rating order returns the items newest first.
- [ ] `sort=rating` asks for the list ordered by rating.
- [ ] `order=desc` returns ratings from 5 to 1, `order=asc` from 1 to 5.
- [ ] `sort=rating` without `order` returns ratings from 5 to 1.
- [ ] `order` without `sort=rating` answers 400.
- [ ] Items without a rating come after all rated items, in both directions.
- [ ] Items with the same rating are ordered newest added first, in both directions. Items without a rating are ordered the same way among themselves.
- [ ] The whole list is ordered before it is split into pages.
- [ ] Rating order works together with the status filter.
- [ ] A request for a sort or a direction that does not exist answers 400 and names the wrong field.
- [ ] The rating rules in [PRD.md](../PRD.md) are unchanged.

## Edge cases

- Items without a rating are planned items, items in progress and completed items that were never rated. All of them stay in the list and count towards the totals.
- The status filter is "planned" or "in progress": no item has a rating, so the list is newest first, without an error.
- The value of `sort` or `order` is misspelled: the answer is 400, not the default order.
- The name of a parameter is misspelled: it is ignored, as any unknown query parameter is. So `sort=rating&ordr=asc` returns ratings from 5 to 1, and `sotr=rating&order=asc` answers 400, because it has `order` without `sort=rating`.
- The list holds only the user's own items, as it does without sorting.

## Out of scope

- Sorting by any other field, such as title or completion date.
- Filtering by type, a separate task in [ROADMAP.md](../ROADMAP.md).
- Filtering by rating.
- Changes to the rules for the rating itself.
