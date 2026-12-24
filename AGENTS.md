# Instructions for coding agents

This project is built with spec-driven development.

## Before you do anything
- Read `specs/mission.md`, `specs/tech-stack.md` and `specs/roadmap.md`.
- The design is in `docs/`: wireframes in `docs/wireframes/`, the UML class
  diagram and sequence diagram in `docs/uml/`. Follow them.

## Rules
- Work on one roadmap phase at a time, on its own git branch.
- Every feature has a folder `specs/YYYY-MM-DD-feature-name/` with
  `plan.md`, `requirements.md` and `validation.md`. Do not start coding a
  feature before these three files exist and I have approved them.
- Ask me questions before you write or change any spec. Do not guess.
- Do not add a new library that is not listed in `specs/tech-stack.md`
  without asking me first.
- If the code and the spec disagree, tell me. Fix the spec as well as the code.
- Keep the code simple enough for a first-year student to read.

## Expo
- This is an Expo (React Native) app. Check current Expo APIs in the
  documentation for agents: https://docs.expo.dev/llms.txt

## Checks
- `npx tsc --noEmit` must pass before you say a task is done.
- Tell me how to see the change in the app (which screen, which button).
