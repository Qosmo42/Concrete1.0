import { ScannedFile, SecretFinding } from "./types";

interface SecretRule {
  id: string;
  rule: string;
  severity: SecretFinding["severity"];
  pattern: RegExp;
  recommendation: string;
  allowInExample?: boolean;
}

const SECRET_RULES: SecretRule[] = [
  {
    id: "github-pat",
    rule: "GitHub Personal Access Token",
    severity: "critical",
    pattern: /\b(?:ghp|gho|ghu|ghs)_[A-Za-z0-9]{20,}\b/g,
    recommendation:
      "Revoke this token in GitHub Settings -> Developer settings and load it from GITHUB_TOKEN in .env.",
  },
  {
    id: "github-fine-grained",
    rule: "GitHub Fine-Grained Token",
    severity: "critical",
    pattern: /\bgithub_pat_[A-Za-z0-9_]{22,}\b/g,
    recommendation:
      "Revoke this fine-grained PAT immediately and move it to an untracked .env file.",
  },
  {
    id: "google-api-key",
    rule: "Google / Firebase API Key",
    severity: "critical",
    pattern: /\bAIza[0-9A-Za-z\-_]{30,}\b/g,
    recommendation:
      "Restrict or rotate this Google API key in Google Cloud Console and store it in environment variables.",
  },
  {
    id: "sk-secret-key",
    rule: "Secret API Key (sk-*)",
    severity: "critical",
    pattern: /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9\-_]{20,}\b/g,
    recommendation:
      "Rotate this API key with the provider and store it exclusively in .env (excluded via .gitignore).",
  },
  {
    id: "aws-access-key",
    rule: "AWS Access Key ID",
    severity: "critical",
    pattern: /\bAKIA[0-9A-Z]{16}\b/g,
    recommendation:
      "Deactivate this IAM access key in AWS Console and inject credentials via environment or IAM roles.",
  },
  {
    id: "private-key-header",
    rule: "Private Cryptographic Key",
    severity: "critical",
    pattern: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/g,
    recommendation:
      "Remove private key material from source control immediately and rotate the keypair.",
  },
  {
    id: "db-uri-credentials",
    rule: "Database URI with Embedded Password",
    severity: "high",
    pattern:
      /\b(?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql|redis):\/\/[^:\s'"`]+:[^@\s'"`]{4,}@[^\s'"`]+/gi,
    recommendation:
      "Move the database connection string to DATABASE_URL in .env and replace with a placeholder in .env.example.",
    allowInExample: true,
  },
  {
    id: "hardcoded-password",
    rule: "Hardcoded Password or Secret Assignment",
    severity: "high",
    pattern:
      /\b(?:password|passwd|db_password|api_secret|client_secret|jwt_secret|auth_secret|app_secret)\b\s*[:=]\s*['"`]([^'"`\s]{6,})['"`]/gi,
    recommendation:
      "Replace hardcoded credentials with process.env / os.environ lookups and document the key in .env.example.",
    allowInExample: true,
  },
];

const PLACEHOLDER_HINTS = [
  "example",
  "placeholder",
  "changeme",
  "your_",
  "your-",
  "<your",
  "replace_me",
  "dummy",
  "sample",
  "xxxx",
  "****",
  "test_secret",
  "localhost",
];

function isExampleFile(filePath: string): boolean {
  const lower = filePath.toLowerCase();
  return (
    lower.endsWith(".env.example") ||
    lower.endsWith(".env.sample") ||
    lower.endsWith(".env.template") ||
    lower.includes("mock") ||
    lower.includes("fixture")
  );
}

function looksLikePlaceholder(value: string): boolean {
  const lower = value.toLowerCase();
  if (lower.includes("${") || lower.includes("process.env") || lower.includes("os.environ")) {
    return true;
  }
  return PLACEHOLDER_HINTS.some((hint) => lower.includes(hint));
}

function redactLine(line: string, matchText: string): string {
  const trimmed = line.trim();
  const redactedToken =
    matchText.length <= 10
      ? "****"
      : `${matchText.slice(0, 5)}****${matchText.slice(-3)}`;
  const replaced = trimmed.replace(matchText, redactedToken);
  return replaced.length > 140 ? `${replaced.slice(0, 137)}...` : replaced;
}

export function checkGitignoreIgnoresEnv(gitignoreContent: string | null): boolean {
  if (!gitignoreContent) return false;
  const lines = gitignoreContent
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));

  return lines.some((line) => {
    const normalized = line.replace(/^\/+/, "");
    return (
      normalized === ".env" ||
      normalized === ".env*" ||
      normalized === ".env.*" ||
      normalized === "*.env" ||
      normalized === ".env.local"
    );
  });
}

export function scanSecretsAndHygiene(
  files: ScannedFile[],
  allPaths: string[],
  gitignoreContent: string | null,
  sourceType: "github" | "local" = "github"
): {
  findings: SecretFinding[];
  hasEnvFile: boolean;
  ignoresEnv: boolean;
} {
  const findings: SecretFinding[] = [];
  const seenKeys = new Set<string>();
  const ignoresEnv = checkGitignoreIgnoresEnv(gitignoreContent);

  const envFilesInRepo = allPaths.filter((p) => {
    const base = p.split("/").pop()?.toLowerCase() ?? "";
    return (
      base === ".env" ||
      base === ".env.local" ||
      base === ".env.development" ||
      base === ".env.production"
    );
  });

  if (envFilesInRepo.length > 0 && !ignoresEnv) {
    for (const envPath of envFilesInRepo) {
      findings.push({
        id: `unignored-env-${envPath}`,
        rule: "Unignored .env File Present",
        severity: "high",
        filePath: envPath,
        lineNumber: 1,
        preview: `${envPath} is present without a matching .env rule in .gitignore`,
        recommendation:
          "Add `.env` and `.env*` (except `!.env.example`) to `.gitignore` and untrack any committed `.env` files.",
      });
    }
  }

  for (const file of files) {
    const base = file.path.split("/").pop()?.toLowerCase() ?? "";
    const isLocalUntrackedEnv =
      sourceType === "local" &&
      ignoresEnv &&
      (base === ".env" ||
        base === ".env.local" ||
        base === ".env.development" ||
        base === ".env.production");
    if (isLocalUntrackedEnv) {
      continue;
    }

    const lines = file.content.split(/\r?\n/);
    const exampleFile = isExampleFile(file.path);

    for (let idx = 0; idx < lines.length; idx++) {
      const line = lines[idx];
      if (!line || line.length > 2000) continue;

      for (const rule of SECRET_RULES) {
        if (rule.allowInExample && exampleFile) continue;

        rule.pattern.lastIndex = 0;
        let match: RegExpExecArray | null;
        while ((match = rule.pattern.exec(line)) !== null) {
          const matchedText = match[0];
          const capturedSecret = match[1] ?? matchedText;

          if (rule.allowInExample && looksLikePlaceholder(capturedSecret)) {
            continue;
          }

          // Avoid flagging regex pattern definitions inside secret scanner files themselves
          if (
            file.path.toLowerCase().includes("secret-scanner") ||
            file.path.toLowerCase().includes("secret_scanner")
          ) {
            continue;
          }

          const dedupKey = `${rule.id}:${file.path}:${idx + 1}`;
          if (seenKeys.has(dedupKey)) continue;
          seenKeys.add(dedupKey);

          findings.push({
            id: dedupKey,
            rule: rule.rule,
            severity: rule.severity,
            filePath: file.path,
            lineNumber: idx + 1,
            preview: redactLine(line, matchedText),
            recommendation: rule.recommendation,
          });
        }
      }
    }
  }

  const severityOrder: Record<SecretFinding["severity"], number> = {
    critical: 0,
    high: 1,
    medium: 2,
  };
  findings.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);

  return {
    findings,
    hasEnvFile: envFilesInRepo.length > 0,
    ignoresEnv,
  };
}
