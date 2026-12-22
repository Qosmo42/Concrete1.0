# Dark Factory for the Exposure track

This repository is the Dark Factory entry from brabema for the Exposure track of the BAND Starfield buildathon 2026. Seven agents built all four stages in one Band room from a single human kickoff. The human sent no further messages. The agents worked through the stages in order, preserving each approved service before extending a copy for the next stage.

The final service plans daily upgrades by weighing how much unaccepted risk each maintenance slot can remove. The final commit of the agent run was `e4f624000b5eb31018410bade10744ac785948aa`.

## Start a service

Choose any of [stage-1/](stage-1/), [stage-2/](stage-2/), [stage-3/](stage-3/) or [stage-4/](stage-4/). Each folder contains a complete service with its own source, `Dockerfile` and `RUN.md`. To start the final version, enter `stage-4/` and follow the build and startup instructions in [its RUN.md](stage-4/RUN.md). Docker installs dependencies during the build. The service runs without network access and does not need an earlier stage running.

## Read the evidence

- [FACTORY.md](FACTORY.md) explains how to set up the seven seats, how they decided whether a stage passed and what the run cost.
- [mandates/](mandates/) contains the instructions for each seat. Compare the Runner and Reviewer mandates to see who gathered evidence and who decided whether to approve a commit.
- [acceptance/](acceptance/) holds the Tester's independent probes by stage. They exercise a running service through its required interfaces.
- [room.json](room.json) is the full Band room download. Follow the commit IDs from assignments and repairs to the four approval decisions.
- [usage.json](usage.json) records token counts by model for the seven sessions, collected with `python -m harness usage`.

## Results

The Planner measured loss for the baseline and the chosen daily upgrade policy on the organizer's world simulator. Reductions are relative to the baseline on the Planner's seed set. These measurements are separate from official judging.

| Stage | Loss reduction | Time |
|---|---:|---:|
| 1 | 54.8% | 40 min |
| 2 | 61.9% | 43 min |
| 3 | 68.3% | 41 min |
| 4 | 66.3% | 40 min |

## Verify a clone

Use the organizer's Python 3.12 environment with Docker available. Run the harness from the organizer package, replacing `<clone>` with the result repository clone.

```sh
python -m harness check <clone> --track exposure
python -m harness run --track exposure --repo <clone> --all --mode isolated
```

Check the claimed stage for each folder. Each should claim its own number and pass the shipped suites through that stage. For `stage-4/`, the post-run verification recorded 8/8, 12/12, 6/6 and 6/6. The shipped suites cover only part of the specification.
