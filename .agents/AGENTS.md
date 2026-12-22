<!-- BEGIN:skill-invocation-rules -->

# 🧠 Mandatory: Skill Inspection & Invocation Before Execution

**EVERY TIME the user gives any command or request, you MUST:**

1. **Mandatory Principles & Skills:**
   - **`using-superpowers`**: Invoke the installed global `using-superpowers` skill BEFORE taking any action or responding (including clarifying questions).
   - **Minimalism & YAGNI**: Keep changes minimal, avoid unrequested abstractions, and reuse existing helpers.
2. **Task-Specific Skills:** Check available global skills (and `.agents/skills/` if present). If any match the task, read their `SKILL.md` BEFORE writing code or taking action.
3. Strictly follow all instructions defined in the matched skill(s).

<!-- END:skill-invocation-rules -->
