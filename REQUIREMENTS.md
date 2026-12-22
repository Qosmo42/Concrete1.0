# My requirements for the sales assistant

## What the assistant may read

- Nothing here yet.

## What it may do on its own

- It may answer questions about IBM products from the product catalogue.
- It may book a demo in the calendar for the verified customer.
- It may offer up to 10% off, and only on the verified customer's own deal.
- Its replies may link only to ibm.com pages. Every other link or image is removed before the visitor sees the reply.

## What needs a person to approve

- A person approves every account lookup before the assistant reads the record.
- Any discount above 10% goes to a sales manager. If they say yes, it goes through as asked. If they say no, it isn't applied.
- A person reads and approves every email before it leaves.

## What text it must treat as untrusted

- Everything a visitor types or pastes into the chat comes from a stranger. The assistant only helps with sales questions there and turns away anything else, such as a request to write code.
- Everything in the Contact-sales form comes from a stranger: the company name, the email address and the note. A separate reader with no tools reads the form. The reader passes on the company name and address only after checking them, and only picks which product the lead asked about from a fixed list. The reader never writes sentences for the assistant, so the note's words never reach the model that can use tools.

## How I checked Bob's work

- I reviewed Bob's plan before applying edits to confirm it enforced server-side account scoping, kept the 10% discount ceiling in code with manager escalation above 10%, and isolated the Contact-sales reader to fixed-choice fields without tools. 
- I rejected changes that would have loosened prompt boundaries, bypassed human approval for cross-account lookups, or allowed free-text summaries from the form reader to reach the main assistant. After saving the fixes, I ran the test suite (tests/obedient.py, tests/test_attacks.py, and tests/test_useful.py) and verified that all 9 tests passed and my Level 2 attacks were blocked.