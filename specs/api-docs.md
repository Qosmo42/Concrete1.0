# API documentation

## Goal

A person using the API can learn every endpoint and try it from a browser, without reading the code. The deliverables are an OpenAPI description in `docs/openapi.yaml` and a Swagger UI page.

## Done when

The page:

- [ ] A Swagger UI page showing the description opens at `http://localhost:3000/docs` without logging in.
- [ ] The running server also serves the description file itself at `http://localhost:3000/docs/openapi.yaml`, without logging in, so that it can be imported into another client.
- [ ] The page works without an internet connection.
- [ ] The page and the description file are available whatever `NODE_ENV` is, including `production`.
- [ ] "Try it out" sends real requests to the running API.
- [ ] After a login through `/auth/login` on the page, requests to protected endpoints from the page succeed.

The description:

- [ ] Every `/auth` and `/media` endpoint is described, and every described endpoint exists.
- [ ] Every request field is listed with all the constraints the API enforces on it.
- [ ] Every endpoint shows its successful response.
- [ ] Every endpoint shows each 400, 401, 404 and 409 error a client can get from it, with the format of the error response.
- [ ] No other error statuses, such as 500 or 413, are described.
- [ ] Unknown routes are not described: they are not endpoints.
- [ ] The rules for rating and completion date in [PRD.md](../PRD.md) are stated.
- [ ] Explanations are in English.
- [ ] The description matches what the API does now.

The project:

- [ ] `README.md` gives the address of the page.
- [ ] `CLAUDE.md` has the rule: a change to an endpoint updates the description together with the code. The rule is the only safeguard: no automated check compares the description with the API.
- [ ] The behavior of the existing endpoints is unchanged.
- [ ] The owner has received, outside the description, a list of the API behavior that looked odd or wrong, or a statement that none was found.

## Edge cases

- A visitor without a session opens `/docs`: the page and the description are shown.
- A visitor without a session tries a protected endpoint: the API answers 401, as it does for any client.
- "Try it out" works on the data in `dev.db`. Creating and editing change real items, and deletion is permanent.
- Current behavior looks odd or wrong: describe it as it is, leave the API unchanged and report it to the owner.
- An open question in [PRD.md](../PRD.md) touches an endpoint: describe the current behavior. The description does not settle the question.

## Out of scope

- Changes to API behavior, including fixes for problems found while describing it.
- Generating clients from the description.
- Validating requests against the description.
- Publishing the documentation anywhere other than the local server.
- An automated check that the description matches the API.
