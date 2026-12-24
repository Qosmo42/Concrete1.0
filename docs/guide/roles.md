# The Guide and the Architect

Deciplain divides the work between two cooperating roles. A role is a job, not a particular AI model: you choose
which provider and model fills each one, and you can change that at any time.

## <span class="dp-guide">The Guide</span>: conversation and coordination

The Guide is your conversational partner. It:

- understands your requests and keeps the context;
- answers questions about status, progress and decisions directly;
- hands analysis, architecture and engineering decisions to the Architect, with the full context;
- brings the Architect's results back to you.

Each reply says whether the Guide answered directly or handed the question to the Architect. The Guide never stands
in for the Architect: if the Architect's model is unavailable, the work stops safely rather than being done silently
by the Guide's model.

## <span class="dp-architect">The Architect</span>: engineering intelligence

The Architect:

- analyses the project and designs the approach;
- produces a plan of tasks with their dependencies, which Deciplain checks automatically before anything runs;
- delegates bounded tasks to coding agents, where they are available;
- reviews every result, and decides on corrections or next steps.

Everything happens only within the permissions you grant. To talk to the Architect directly, start your message with
"Architect," or use **Ask Architect** in the message box.

## Working together

```
 you ──▶ Guide ──▶ Architect ──▶ plan ──▶ (coding agent in a sandbox) ──▶ tests in isolation ──▶ your project
          ▲                        │                                                 │
          └──── results, questions and approvals come back to you ◀─────────────────┘
```

- **Questions.** When information is missing, the roles ask a simple question in the chat. If it is not answered
  within five minutes, that task is parked while independent tasks continue. Silence is never taken as approval.
- **Approvals.** Sensitive steps wait for your explicit approval in the app. The approval is bound to that exact task
  and scope. A model can never approve its own work.
- **Stop & Hold.** Stops all autonomous work at once and keeps every checkpoint. Your explanation goes to the
  Architect for a revised plan. Work resumes only when you choose **Release Hold**.

## Choosing models for the roles

The Architect benefits most from a strong reasoning model. The Guide needs a good conversational model and can be
lighter. Nothing forces a choice: both roles can use the same model, different providers, or local models. See
[AI providers and custom APIs](providers.md).
