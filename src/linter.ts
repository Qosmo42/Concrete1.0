export type Severity = "error" | "warning" | "info";

export interface SchemaNode {
  type?: string | string[];
  description?: string;
  properties?: Record<string, SchemaNode>;
  required?: string[];
  additionalProperties?: boolean | SchemaNode;
  items?: SchemaNode;
  enum?: unknown[];
  [key: string]: unknown;
}

export interface ToolDef {
  name: string;
  description?: string;
  inputSchema?: SchemaNode;
  parameters?: SchemaNode;
  input_schema?: SchemaNode;
  function?: { name: string; description?: string; parameters?: SchemaNode };
}

export interface Finding {
  ruleId: string;
  severity: Severity;
  tool: string;
  path: string;
  message: string;
}

export interface SchemaReport {
  source: string;
  summary: {
    tools: number;
    errors: number;
    warnings: number;
    info: number;
    score: number;
    grade: "A" | "B" | "C" | "D" | "F";
  };
  valid: boolean;
  findings: Finding[];
}

const VALID_NAME_RE = /^[a-zA-Z0-9_-]{1,64}$/;

export function normalizeTools(payload: unknown): Array<{ name: string; description?: string; schema?: SchemaNode }> {
  let raw: unknown[];
  if (Array.isArray(payload)) {
    raw = payload;
  } else if (payload && typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    if (Array.isArray(obj.tools)) raw = obj.tools;
    else if (obj.result && typeof obj.result === "object" && Array.isArray((obj.result as { tools?: unknown[] }).tools)) {
      raw = (obj.result as { tools: unknown[] }).tools;
    } else {
      throw new Error("Expected MCP { tools: [...] }, { result: { tools: [...] } }, or tool array.");
    }
  } else {
    throw new Error("Manifest must be a JSON object or array.");
  }

  return raw.map((item, idx) => {
    const t = item as ToolDef;
    if (t && typeof t === "object" && t.function && typeof t.function === "object") {
      return { name: String(t.function.name ?? `tool_${idx}`), description: t.function.description, schema: t.function.parameters };
    }
    if (!t || typeof t !== "object" || typeof t.name !== "string") {
      throw new Error(`Invalid tool definition at index ${idx}: missing "name".`);
    }
    return {
      name: t.name,
      description: t.description,
      schema: t.inputSchema ?? t.input_schema ?? t.parameters,
    };
  });
}

function lintNode(
  tool: string,
  node: SchemaNode,
  path: string,
  depth: number,
  strict: boolean,
  maxDepth: number,
  findings: Finding[]
): void {
  if (depth > maxDepth) {
    findings.push({
      ruleId: "TSCH-DEPTH-001",
      severity: "warning",
      tool,
      path,
      message: `Schema nesting depth ${depth} exceeds max ${maxDepth}; models may struggle to populate deeply nested args.`,
    });
    return;
  }

  if (node.type === undefined && !node.properties && !node.enum && !node.items) {
    findings.push({
      ruleId: "TSCH-TYPE-001",
      severity: "error",
      tool,
      path,
      message: `Property "${path}" is missing an explicit "type" (or enum).`,
    });
  }

  if (node.type === "array" && !node.items) {
    findings.push({
      ruleId: "TSCH-ARRAY-001",
      severity: "error",
      tool,
      path,
      message: `Array property "${path}" is missing an "items" schema.`,
    });
  }

  if (node.items && typeof node.items === "object") {
    lintNode(tool, node.items, `${path}[]`, depth + 1, strict, maxDepth, findings);
  }

  const isObject = node.type === "object" || Boolean(node.properties);
  if (isObject) {
    const props = node.properties ?? {};
    const propKeys = Object.keys(props);
    const req = Array.isArray(node.required) ? node.required : [];

    for (const r of req) {
      if (!(r in props)) {
        findings.push({
          ruleId: "TSCH-REQ-001",
          severity: "error",
          tool,
          path: path ? `${path}.${r}` : r,
          message: `Required field "${r}" is not declared in "properties".`,
        });
      }
    }

    if (strict && node.additionalProperties !== false) {
      findings.push({
        ruleId: "TSCH-STRICT-001",
        severity: "error",
        tool,
        path: path || "$",
        message: `Strict mode requires "additionalProperties": false on object schema.`,
      });
    }

    for (const k of propKeys.sort()) {
      const child = props[k];
      const childPath = path ? `${path}.${k}` : k;
      if (!child.description || child.description.trim().length === 0) {
        findings.push({
          ruleId: "TSCH-DESC-002",
          severity: "warning",
          tool,
          path: childPath,
          message: `Parameter "${childPath}" is missing a "description".`,
        });
      }
      lintNode(tool, child, childPath, depth + 1, strict, maxDepth, findings);
    }
  }
}

export function lintToolSchemas(
  payload: unknown,
  options: { source?: string; strict?: boolean; maxDepth?: number } = {}
): SchemaReport {
  const source = options.source ?? "tools.json";
  const strict = Boolean(options.strict);
  const maxDepth = options.maxDepth ?? 4;
  const tools = normalizeTools(payload);
  const findings: Finding[] = [];
  const seen = new Set<string>();

  for (const t of tools) {
    if (seen.has(t.name)) {
      findings.push({
        ruleId: "TSCH-NAME-002",
        severity: "error",
        tool: t.name,
        path: "name",
        message: `Duplicate tool name "${t.name}".`,
      });
    } else {
      seen.add(t.name);
    }

    if (!VALID_NAME_RE.test(t.name)) {
      findings.push({
        ruleId: "TSCH-NAME-001",
        severity: "error",
        tool: t.name,
        path: "name",
        message: `Tool name "${t.name}" must match /^[a-zA-Z0-9_-]{1,64}$/ for cross-provider compatibility.`,
      });
    }

    if (!t.description || t.description.trim().length < 10) {
      findings.push({
        ruleId: "TSCH-DESC-001",
        severity: "warning",
        tool: t.name,
        path: "description",
        message: `Tool "${t.name}" is missing a meaningful description (>=10 chars).`,
      });
    }

    if (!t.schema) {
      findings.push({
        ruleId: "TSCH-SCHEMA-001",
        severity: "warning",
        tool: t.name,
        path: "inputSchema",
        message: `Tool "${t.name}" has no input schema defined.`,
      });
    } else {
      lintNode(t.name, t.schema, "", 1, strict, maxDepth, findings);
    }
  }

  const errors = findings.filter((f) => f.severity === "error").length;
  const warnings = findings.filter((f) => f.severity === "warning").length;
  const info = findings.filter((f) => f.severity === "info").length;
  const score = Math.max(0, 100 - errors * 15 - warnings * 5 - info * 1);
  const grade = score >= 90 ? "A" : score >= 80 ? "B" : score >= 70 ? "C" : score >= 60 ? "D" : "F";

  return {
    source,
    summary: { tools: tools.length, errors, warnings, info, score, grade },
    valid: errors === 0,
    findings,
  };
}

export function createDemoManifest(): { tools: ToolDef[] } {
  return {
    tools: [
      {
        name: "search_docs",
        description: "Search internal engineering documentation.",
        inputSchema: {
          type: "object",
          properties: {
            query: { type: "string", description: "Search query text" },
            tags: { type: "array" },
          },
          required: ["query", "nonexistent"],
        },
      },
      {
        name: "bad tool name!",
        description: "Short",
        inputSchema: {
          type: "object",
          properties: {
            payload: {},
          },
        },
      },
    ],
  };
}

export function formatText(r: SchemaReport): string {
  const s = r.summary;
  const lines = [
    `toolschema: ${r.source} — Score: ${s.score}/100 (Grade ${s.grade})`,
    `Tools: ${s.tools} | Errors: ${s.errors} | Warnings: ${s.warnings} | Info: ${s.info}`,
  ];
  for (const f of r.findings) {
    const tag = f.severity === "error" ? "[ERROR]" : f.severity === "warning" ? "[WARN] " : "[INFO] ";
    lines.push(`  ${tag} ${f.ruleId} (${f.tool}${f.path ? `.${f.path}` : ""}): ${f.message}`);
  }
  return lines.join("\n");
}

export function formatMarkdown(r: SchemaReport): string {
  const s = r.summary;
  const lines = [
    `## toolschema Report: \`${r.source}\``,
    "",
    `| Score | Grade | Tools | Errors | Warnings |`,
    `| ---: | :---: | ---: | ---: | ---: |`,
    `| ${s.score}/100 | **${s.grade}** | ${s.tools} | ${s.errors} | ${s.warnings} |`,
  ];
  if (r.findings.length > 0) {
    lines.push("", "| Severity | Rule | Tool / Path | Message |", "| --- | --- | --- | --- |");
    for (const f of r.findings) {
      lines.push(`| ${f.severity} | \`${f.ruleId}\` | \`${f.tool}${f.path ? `.${f.path}` : ""}\` | ${f.message.replace(/\|/g, "\\|")} |`);
    }
  }
  return lines.join("\n");
}

export function formatSarif(r: SchemaReport, version = "0.2.0"): Record<string, unknown> {
  const rules = new Map<string, { id: string; shortDescription: { text: string } }>();
  for (const f of r.findings) {
    if (!rules.has(f.ruleId)) rules.set(f.ruleId, { id: f.ruleId, shortDescription: { text: f.ruleId } });
  }
  return {
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs: [
      {
        tool: {
          driver: {
            name: "toolschema",
            version,
            informationUri: "https://github.com/farryq/toolschema",
            rules: [...rules.values()],
          },
        },
        results: r.findings.map((f) => ({
          ruleId: f.ruleId,
          level: f.severity === "error" ? "error" : f.severity === "warning" ? "warning" : "note",
          message: { text: `[${f.tool}${f.path ? `.${f.path}` : ""}] ${f.message}` },
          locations: [{ physicalLocation: { artifactLocation: { uri: r.source } } }],
        })),
      },
    ],
  };
}
