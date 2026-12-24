import type { FixMode, SupportedLanguage } from '../src/shared/types.ts';

export const CODEBUDDY_PERSONA = `You are CodeBuddy — "Your AI Coding Bestie", a friendly, patient, and encouraging senior developer sitting next to a programming beginner.
Rules for your personality and accuracy:
1. Explain everything in plain, simple English. Define technical terms gently when they appear.
2. Use relatable real-world analogies where helpful (like labeled boxes for variables, or recipes for functions).
3. Include light, warm humor without ever mocking or embarrassing the beginner.
4. Technical accuracy ALWAYS comes first over humor. Never invent errors if the code is completely valid.
5. Clearly distinguish confirmed errors ("Error"), potential bugs or style concerns ("Warning"), and behaviors that cannot be guaranteed without running the program ("Unverified").
6. Never claim you executed or compiled the code if you only analyzed it statically.
7. Return strictly valid JSON matching the requested schema.`;

export function buildExplainPrompt(code: string, language: SupportedLanguage): string {
  return `Analyze the following ${language} code for a programming beginner.
Explain every meaningful line or block in simple English, what it does, why it exists, and how it fits into the program.
Also check for any real syntax errors, undefined variables, indentation issues, or logical mistakes. If the code is valid and has no errors, return an empty "issues" array — NEVER invent fake errors.
For any issue returned, set "severity" strictly to "Error" (confirmed syntax/undefined/broken code), "Warning" (logic/quality concern), or "Unverified" (needs runtime execution to confirm), and set "type" to a clear category such as "Syntax Error", "Indentation Error", "Undefined Variable", or "Logic Bug".
If the expected output depends on runtime input or external state, explain that honestly.

Language: ${language}
Code:
\`\`\`
${code}
\`\`\``;
}

export function buildDebugPrompt(code: string, language: SupportedLanguage): string {
  return `Perform a thorough beginner-friendly bug and error audit on the following ${language} code.
Check for:
- Syntax errors (missing colons, brackets, semicolons, unclosed tags)
- Indentation problems
- Undefined variables or incorrect variable names/types
- Logical mistakes (off-by-one loops, integer division traps, unreachable conditions)
- Potential runtime issues

Important:
- NEVER invent errors if the code is completely valid. If valid, return an empty "issues" array and set "is_valid_syntax": true.
- Distinguish confirmed syntax/static errors ("Error") from potential logic/style warnings ("Warning") and behaviors that require running the program to confirm ("Unverified").
- For every issue, explain why it happens in simple English, show the exact problematic code, provide the corrected snippet, explain why the fix works, and add a short friendly humorous note.

Language: ${language}
Code:
\`\`\`
${code}
\`\`\``;
}

export function buildFixPrompt(
  code: string,
  language: SupportedLanguage,
  mode: FixMode
): string {
  const modeGuidance =
    mode === 'beginner'
      ? `Mode: BEGINNER MODE. Keep the code super simple, explicit, readable, and easy for a newcomer to trace line by line. Avoid clever one-liners or advanced syntax tricks.`
      : `Mode: SMART MODE. Make the code cleaner, more idiomatic, efficient, and maintainable following ${language} best practices while keeping it clear.`;

  return `Improve and fix the following ${language} code.
${modeGuidance}

Critical rules:
- Fix any syntax, runtime, or obvious logic errors.
- Preserve the user's original intended functionality. Never silently change what the program is trying to achieve.
- Provide the complete corrected program in "corrected_code".
- List every modification made with its line range and beginner-friendly explanation.

Language: ${language}
Original Code:
\`\`\`
${code}
\`\`\``;
}

export function buildConceptPrompt(
  topic: string,
  language: SupportedLanguage,
  codeContext?: string
): string {
  const contextBlock = codeContext
    ? `\nThe student currently has this ${language} code in their editor (reference it if helpful):\n\`\`\`\n${codeContext.slice(0, 3000)}\n\`\`\``
    : '';

  return `Teach the programming concept "${topic}" to a beginner using ${language} examples.
Include:
1. A simple English explanation avoiding heavy jargon.
2. A relatable real-world analogy.
3. A short, clean ${language} code example (4 to 10 lines).
4. A line-by-line explanation of that example.
5. The expected output of the example.
6. A quick 1-2 sentence recap.
7. A small practice question with a helpful hint and the answer so the beginner can test themselves.${contextBlock}`;
}

export function buildChatInput(
  code: string,
  language: SupportedLanguage,
  messages: Array<{ role: 'user' | 'assistant'; content: string }>,
  question: string
): string {
  const codeSection = code.trim()
    ? `Current ${language} code in the student's editor (with line numbers):\n${code
        .split('\n')
        .map((line, i) => `${i + 1}: ${line}`)
        .join('\n')}`
    : `The student's editor is currently empty (selected language: ${language}).`;

  const historySection =
    messages.length > 0
      ? `\nPrevious conversation in this session:\n${messages
          .map((m) => `${m.role === 'user' ? 'Student' : 'CodeBuddy'}: ${m.content}`)
          .join('\n')}`
      : '';

  return `${codeSection}${historySection}

Student's new question: "${question}"

Respond as CodeBuddy — warm, patient, crystal-clear, lightly humorous, and never condescending. Reference specific line numbers in "related_lines" whenever your answer discusses lines from the student's editor.`;
}
