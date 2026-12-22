# PRD: mediateka

## Product

A REST API where one person keeps their own list of books, movies, series and games: what they plan to get to, what is in progress and what they have finished. Each user is a single person with a private list. There is no frontend; clients are `curl` or any HTTP client. The project runs locally only and is a learning project with fictional data.

## Features

- Accounts: register, log in, log out, see the current user.
- Media items: add, view, edit, delete. An item has a title, type, status, rating and completion date.
- List: newest first, or optionally sorted by rating (`sort=rating`, `order=desc|asc`), filtered by status and by type (one of each), split into pages.

## Business rules

Rules marked (code) describe current behavior that the owner has not explicitly confirmed.

### Ownership

- A user sees and changes only their own items. There are no roles and no shared lists.
- (code) Another user's item is reported as not found.

### Items

- Types: book, movie, series, game.
- Statuses: planned, in progress, completed. There are no other statuses, transition rules or series progress.
- (code) A new item is planned unless a status is given. Any status can change to any other.
- (code) The title is 1 to 100 characters after trimming spaces.
- (code) The type can be changed after creation.
- (code) Several items may have the same title and type.

### Rating and completion date

- A rating is a whole number from 1 to 5 and exists only on completed items.
- (code) The rating is optional on a completed item. It can be changed, but not removed while the item stays completed.
- (code) Rating an item that is not completed is rejected.
- (code) The completion date is set by the server when an item becomes completed, and the client cannot set it.
- (code) Editing a completed item keeps its completion date.
- (code) Leaving the completed status erases the rating and completion date. Completing the item again sets a new date.

### List and deletion

- (code) 20 items per page by default, at most 100.
- (code) Deleting an item is permanent.

### Accounts and sessions

There are no further account or security requirements beyond current behavior.

- (code) One account per email; letter case is ignored.
- (code) A password has at least 8 characters.
- (code) A session lasts 7 days and is not extended by use. Logging in again keeps earlier sessions.
- (code) A wrong email and a wrong password give the same login error. Registration does reveal that an email is taken.

## Not planned now

Further features and rules will be discussed separately.

## Open questions

- Will there be a frontend?
- Should repeat viewings, readings or playthroughs be recorded?
- Should a completion date be settable in the past?
- Should a rating be removable from a completed item?
- Is erasing the rating and date on leaving completed intended?
- Should the type stay editable?
- Are duplicate items acceptable?
- Is a trash bin needed, or is deletion final?
- Should there be limits, such as items per user?
- What are the working rules: branches, commits, language of messages, required checks, files that must not be touched?
