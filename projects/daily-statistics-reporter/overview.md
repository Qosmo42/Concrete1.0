# Daily Statistics Reporter: overview

[Summary](README.md) · **Overview** · [Features](features.md) · [Architecture](architecture.md) · [Roadmap](roadmap.md)  
[← All projects](../../PROJECTS.md)

## What it does

An automation tool that produces a daily statistics report without anyone compiling it by hand. Every day it pulls the figures from a PostgreSQL database, builds a formatted report and emails it to the people who need it. It started as a C# console application and was later rebuilt in Python.

## The problem it solves

Compiling the same figures every day by hand is slow and error-prone. This tool collects, formats and sends the report automatically.

## Intended users and use cases

- Managers who receive the daily report
- Staff who used to compile it by hand

## Development status

Completed (2024 to 2025).

> Presentation material only. The source code of this project is private and is not published here. See [LICENSE](../../LICENSE).
