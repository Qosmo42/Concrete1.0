# SecureExam: high-level architecture

[Summary](README.md) · [Overview](overview.md) · [Features](features.md) · **Architecture** · [Roadmap](roadmap.md)  
[← All projects](../../PROJECTS.md)

Each candidate computer runs the desktop shell. Answers go to an examiner server on the local network, which grades them in isolated containers and shows the results on the monitor.

```mermaid
flowchart LR
  C1[Candidate shell - WPF] -- answers --> MON[Examiner server and monitor]
  C2[Candidate shell - WPF] -- answers --> MON
  MON --> GR[Grader: hidden tests in isolated Docker containers]
  GR --> MON
  MON --> REV[Interviewer review and marks]
```

## Design points

- Hidden test cases stay only on the examiner server
- Candidates enroll with a short PIN shown by the examiner

This diagram is a simplified, high-level view. Hosts, ports, credentials, database schemas, deployment scripts and internal logic are deliberately left out.

> Presentation material only. The source code of this project is private and is not published here. See [LICENSE](../../LICENSE).
