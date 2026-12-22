<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

<!-- BEGIN:project-guidelines -->

# 📘 Mandatory: Read Project Guidelines

**BEFORE writing any code, you MUST read `GUIDELINE.md` in the project root.**

This file contains:

- Project architecture & folder structure conventions
- Coding standards (TypeScript, React, Tailwind CSS v4)
- Environment variable rules (hanya `.env` tunggal)
- PWA (Serwist) configuration guidelines
- SEO & performance requirements
- Git conventions
- Dos and Don't for AI agents

Failure to follow these guidelines will result in inconsistent, non-maintainable code.
<!-- END:project-guidelines -->

<!-- BEGIN:skill-invocation-rules -->

# 🧠 Mandatory: Skill Inspection & Invocation Before Execution

**EVERY TIME the user gives any command or request, you MUST:**

1. **Mandatory Principles & Skills:**
   - **`using-superpowers`**: Invoke the installed global `using-superpowers` skill BEFORE taking any action or responding (including clarifying questions).
   - **Minimalism & YAGNI**: Keep changes minimal, avoid unrequested abstractions, and reuse existing helpers.
2. **Task-Specific Skills:** Check available global skills (and `.agents/skills/` if present). If any match the task, read their `SKILL.md` BEFORE writing code or taking action.
3. Strictly follow all instructions defined in the matched skill(s).

<!-- END:skill-invocation-rules -->
