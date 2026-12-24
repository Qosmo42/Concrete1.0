# Tutorial: your first project

This walk-through takes about ten minutes. It uses a small folder of your own, a model for each role, and only
read-only permissions. Nothing in your folder changes.

## Before you start

- Deciplain is installed ([Download](../download.md)) and you have finished the [first start](../getting-started/first-start.md).
- Both roles have a model. If not, choose **Set up models** in the chat. A local model works fine for this
  tutorial.
- You have a small project folder, for example a script with a README.

## 1. Watch the demonstration (optional)

**See a demonstration**, from the first-run guide or **Help**, plays a recorded, simulated project: planning, a
failed test and its correction, an approval, and a safe stop. It sends nothing to any service, so it is a safe way to
see what the views mean.

![The offline demonstration](../screenshots/demonstration.png){ .dp-shot }

## 2. Open the folder

Choose **Open Folder** and pick your folder in the system dialog. Give the project a name and a short objective, for
example "Add a command-line option to set the output file". The project opens **read-only**.

## 3. Talk to the Guide

Ask something about the project, for example: *What does this project do, and what would you change first?* The
Guide answers directly or hands the question to the Architect. Each reply says which happened.

![A conversation](../screenshots/conversation.png){ .dp-shot }

## 4. Ask the Architect for a plan

Start a message with "Architect," or use **Ask Architect**: *Architect, plan how to add an `--output` option, with
tests.* The Architect replies with a plan of tasks and their dependencies. Deciplain checks the plan before anything
can run. Open **Tasks & Evidence** to see the plan as a graph.

## 5. Look at the controls

Open **Project Controls**:

- **Permissions & Approvals** shows what the project may do. It is still read-only.
- **Diagnostics** shows whether each role's provider is reachable.
- **Pause**, **Stop**, **Suspend AI access** and **Revoke** are explained in
  [Projects and permissions](../guide/projects.md#pause-stop-suspend-and-revoke).

## 6. Going further (Linux)

On Linux, you can let a coding agent carry out the plan:

1. Sign in to an agent in [Connected accounts](../guide/connected-accounts.md).
2. In **Permissions & Approvals**, allow scoped writes for the paths the plan needs, and **Save permissions**.
3. Choose **Start background work**.

Each change runs in a sandbox and is applied only after your project's tests pass in isolation. You can follow every
step in **Tasks & Evidence**, approve or reject gated steps, and use **Stop & Hold** at any time.
