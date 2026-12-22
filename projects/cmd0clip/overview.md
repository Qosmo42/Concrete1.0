# Cmd0clip: overview

[Summary](README.md) · **Overview** · [Features](features.md) · [Architecture](architecture.md) · [Roadmap](roadmap.md)  
[← All projects](../../PROJECTS.md)

## What it does

cmd0 run as a company of AI agents (a CEO, specialist leads, engineers and verifiers) on top of Paperclip. The additions make the agents follow a plan: no agent can hand work to another until the CEO agent or the human board has approved a plan, and every result has to pass both requirements verification and technical verification before it counts.

## The problem it solves

When AI agents can wake each other freely, work runs ahead of any agreed plan and unfinished results get marked as done. Cmd0clip adds governance: plans are approved first, hand-offs are gated, and two independent verifier roles have to sign off.

## Intended users and use cases

- People running teams of AI agents who need an approval step before work is delegated
- Anyone evaluating how reliably agents finish real tasks without human help

## Development status

Experimental; runs locally (last update October 2026).

> **Credit:** Cmd0clip is built on [Paperclip](https://github.com/paperclipai/paperclip), the open-source (MIT) app for managing AI agents at work, by Paperclip AI. Paperclip's code is theirs; this page describes only the additions made on top of it.

> Presentation material only. The source code of this project is private and is not published here. See [LICENSE](../../LICENSE).
