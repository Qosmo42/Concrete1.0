export interface TagIssue {
  tag: string;
  line: number;
  code: "UNCLOSED_TAG" | "UNEXPECTED_CLOSE_TAG" | "MISMATCHED_TAG";
  message: string;
}

export interface FormatResult {
  formatted: string;
  changed: boolean;
  charsSaved: number;
  tagIssues: TagIssue[];
}

const VOID_TAGS = new Set(["br", "hr", "img", "input", "meta", "link"]);
const TAG_RE = /<(\/?)([A-Za-z][A-Za-z0-9_-]*)(?:\s[^>]*)?(\/?)>/g;

export function lintPromptTags(text: string): TagIssue[] {
  const issues: TagIssue[] = [];
  const stack: Array<{ tag: string; line: number }> = [];
  const lines = text.split(/\r?\n/);
  let inFence = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().startsWith("```")) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    // Strip inline code spans before scanning tags
    const cleaned = line.replace(/`[^`]*`/g, "");
    TAG_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = TAG_RE.exec(cleaned)) !== null) {
      const isClose = m[1] === "/";
      const tag = m[2].toLowerCase();
      const isSelfClosing = m[3] === "/" || VOID_TAGS.has(tag);

      if (isSelfClosing) continue;

      if (!isClose) {
        stack.push({ tag, line: i + 1 });
      } else {
        if (stack.length === 0) {
          issues.push({
            tag,
            line: i + 1,
            code: "UNEXPECTED_CLOSE_TAG",
            message: `Unexpected closing tag </${tag}> at line ${i + 1}`,
          });
        } else {
          const top = stack[stack.length - 1];
          if (top.tag === tag) {
            stack.pop();
          } else {
            issues.push({
              tag,
              line: i + 1,
              code: "MISMATCHED_TAG",
              message: `Mismatched closing tag </${tag}> at line ${i + 1} (expected </${top.tag}> opened at line ${top.line})`,
            });
            // Pop if matching ancestor exists
            const idx = stack.map((s) => s.tag).lastIndexOf(tag);
            if (idx !== -1) stack.splice(idx);
          }
        }
      }
    }
  }

  for (const open of stack) {
    issues.push({
      tag: open.tag,
      line: open.line,
      code: "UNCLOSED_TAG",
      message: `Unclosed tag <${open.tag}> opened at line ${open.line}`,
    });
  }

  return issues;
}

export function formatPromptText(input: string): FormatResult {
  // Normalize CRLF/CR -> LF
  let out = input.replace(/\r\n?/g, "\n");
  // Remove trailing horizontal whitespace on every line
  out = out
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n");

  // Collapse 3+ consecutive blank lines outside fenced code blocks
  const lines = out.split("\n");
  const normalized: string[] = [];
  let inFence = false;
  let blankRun = 0;

  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      inFence = !inFence;
      blankRun = 0;
      normalized.push(line);
      continue;
    }
    if (!inFence && line.trim() === "") {
      blankRun++;
      if (blankRun <= 1) {
        normalized.push("");
      }
    } else {
      blankRun = 0;
      normalized.push(line);
    }
  }

  const formatted = normalized.join("\n").replace(/^\n+/, "").replace(/\n*$/, "\n");
  const tagIssues = lintPromptTags(formatted);

  return {
    formatted,
    changed: formatted !== input,
    charsSaved: Math.max(0, input.length - formatted.length),
    tagIssues,
  };
}

export const DEMO_PROMPT = `# System Prompt   \r\n\r\n\r\n\r\n<rules>\r\n- Answer concisely.   \r\n- Cite file paths.\r\n\r\n\r\n<context>\r\nRepository: demo-app\r\n</context>\r\n`;
