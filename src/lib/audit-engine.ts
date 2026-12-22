import crypto from "crypto";
import { generateTailoredReadme } from "./readme-generator";
import { scanSecretsAndHygiene } from "./secret-scanner";
import { buildAsciiTree, detectStack } from "./stack-detector";
import {
  ActionableFix,
  AuditResult,
  CategoryScore,
  NormalizedRepoData,
} from "./types";

function getGrade(score: number): { grade: AuditResult["grade"]; label: string } {
  if (score >= 90) return { grade: "A+", label: "Portfolio Ready" };
  if (score >= 80) return { grade: "A", label: "Strong Engineering Shape" };
  if (score >= 65) return { grade: "B", label: "Good Core, Needs Polish" };
  if (score >= 45) return { grade: "C", label: "Needs Key Hygiene & Docs" };
  return { grade: "D", label: "Early Draft / High Risk" };
}

export function runAuditEngine(repo: NormalizedRepoData): AuditResult {
  const lowerPaths = repo.allPaths.map((p) => p.toLowerCase());

  const readmeFile = repo.files.find((f) => /^readme(\.md|\.txt)?$/i.test(f.path));
  const gitignoreFile = repo.files.find((f) => f.path.toLowerCase() === ".gitignore");
  const envExampleFile = repo.files.find((f) => {
    const l = f.path.toLowerCase();
    return l === ".env.example" || l === ".env.sample" || l === ".env.template";
  });
  const licensePath = lowerPaths.find(
    (p) => p === "license" || p === "license.md" || p === "license.txt" || p === "copying"
  );

  const stack = detectStack(repo.allPaths, repo.files, repo.languages);
  const folderTree = buildAsciiTree(repo.allPaths, repo.name);
  const { findings: secretFindings, hasEnvFile, ignoresEnv } = scanSecretsAndHygiene(
    repo.files,
    repo.allPaths,
    gitignoreFile?.content ?? null,
    repo.sourceType
  );

  const readmeContent = readmeFile?.content ?? "";
  const hasReadme = Boolean(readmeFile && readmeContent.trim().length > 0);
  const readmeSubstantial = readmeContent.trim().length >= 300;
  const readmeHasSetup =
    /install|setup|getting started|quick start|npm |pip |mvn |gradle|cmake|cargo|docker/i.test(
      readmeContent
    );
  const readmeHasScreenshots =
    /screenshot|demo|preview|!\[.*\]\(.*\)|<img\s/i.test(readmeContent);
  const readmeHasFeaturesOrStructure =
    /features|overview|tech stack|structure|architecture/i.test(readmeContent);

  const fixes: ActionableFix[] = [];

  // 1. Documentation (25 pts)
  let docScore = 0;
  if (hasReadme) docScore += 8;
  if (readmeSubstantial) docScore += 4;
  if (readmeHasSetup) docScore += 5;
  if (readmeHasFeaturesOrStructure) docScore += 4;
  if (readmeHasScreenshots) docScore += 4;

  if (!hasReadme) {
    fixes.push({
      id: "missing-readme",
      severity: "critical",
      category: "documentation",
      title: "Missing README.md",
      description: "Recruiters and developers rely on README.md as the entry point for every repository.",
      actionHint: "Open the README Generator tab to copy or download a tailored README.md.",
      impactPoints: 17,
    });
  } else {
    if (!readmeHasSetup) {
      fixes.push({
        id: "missing-setup-instructions",
        severity: "high",
        category: "documentation",
        title: "Missing setup instructions in README.md",
        description: "Your README lacks install or run commands so others cannot run the project locally.",
        actionHint: `Add a Getting Started section with \`${stack.installCommand}\` and \`${stack.devCommand}\`.`,
        impactPoints: 5,
      });
    }
    if (!readmeHasScreenshots) {
      fixes.push({
        id: "missing-screenshots",
        severity: "medium",
        category: "documentation",
        title: "Add screenshots or demo section",
        description: "Visual previews significantly boost engagement on portfolio repositories.",
        actionHint: "Add a Screenshots / Live Demo section with 1–2 UI captures or terminal GIFs.",
        impactPoints: 4,
      });
    }
    if (!readmeSubstantial) {
      fixes.push({
        id: "thin-readme",
        severity: "medium",
        category: "documentation",
        title: "Expand short README.md",
        description: "The existing README is under 300 characters and omits project context.",
        actionHint: "Use the generated README template to add Overview, Tech Stack, and Project Structure.",
        impactPoints: 4,
      });
    }
  }

  const docCategory: CategoryScore = {
    id: "documentation",
    label: "Documentation",
    score: docScore,
    maxScore: 25,
    summary: hasReadme
      ? `${readmeContent.split(/\r?\n/).length} lines in README`
      : "No README found",
    checks: [
      {
        label: "README.md present",
        passed: hasReadme,
        detail: hasReadme ? `${readmeFile?.path} detected` : "Create a README.md at repo root",
      },
      {
        label: "Substantial overview (>300 chars)",
        passed: readmeSubstantial,
        detail: `${readmeContent.trim().length} characters`,
      },
      {
        label: "Setup & run instructions",
        passed: readmeHasSetup,
        detail: readmeHasSetup ? "Install/run commands found" : "Missing setup commands",
      },
      {
        label: "Screenshots / demo media",
        passed: readmeHasScreenshots,
        detail: readmeHasScreenshots ? "Visual media or demo section found" : "Add screenshots or demo link",
      },
    ],
  };

  // 2. Hygiene & Security (25 pts)
  let hygieneScore = 0;
  const hasGitignore = Boolean(gitignoreFile);
  const hasLicense = Boolean(licensePath || repo.licenseName);
  const hasEnvExample = Boolean(envExampleFile);
  const needsEnvExample = stack.envVars.length > 0 || hasEnvFile;

  if (hasGitignore) hygieneScore += 6;
  if (hasEnvExample || !needsEnvExample) hygieneScore += 5;
  if (hasLicense) hygieneScore += 6;

  const secretPenalty = Math.min(8, secretFindings.length * 4);
  hygieneScore += Math.max(0, 8 - secretPenalty);

  if (!hasGitignore) {
    fixes.push({
      id: "missing-gitignore",
      severity: "high",
      category: "hygiene",
      title: "Missing .gitignore file",
      description: "Without .gitignore, dependencies, build artifacts, and .env files risk getting committed.",
      actionHint: "Add a standard .gitignore for your stack and ignore `.env*`, `node_modules`, and build folders.",
      impactPoints: 6,
    });
  } else if (hasEnvFile && !ignoresEnv) {
    fixes.push({
      id: "env-not-ignored",
      severity: "critical",
      category: "hygiene",
      title: ".env file is not ignored in .gitignore",
      description: "A local .env file exists while .gitignore does not explicitly exclude .env files.",
      actionHint: "Add `.env` and `.env*` (with `!.env.example`) to `.gitignore`.",
      impactPoints: 4,
    });
  }

  if (needsEnvExample && !hasEnvExample) {
    fixes.push({
      id: "missing-env-example",
      severity: "medium",
      category: "hygiene",
      title: "No .env.example found",
      description: `Detected environment variable usage (${stack.envVars.slice(0, 3).join(", ") || ".env"}) without an example template.`,
      actionHint: "Add `.env.example` with empty keys so contributors know which variables to configure.",
      impactPoints: 5,
    });
  }

  if (!hasLicense) {
    fixes.push({
      id: "missing-license",
      severity: "low",
      category: "hygiene",
      title: "Add a LICENSE file",
      description: "Repositories without an explicit license leave usage rights ambiguous for reviewers.",
      actionHint: "Add an MIT or Apache-2.0 LICENSE file via GitHub's 'Add file -> Create new file -> LICENSE'.",
      impactPoints: 6,
    });
  }

  if (secretFindings.length > 0) {
    fixes.push({
      id: "secret-leaks-detected",
      severity: "critical",
      category: "hygiene",
      title: `Resolve ${secretFindings.length} secret or hygiene flag${secretFindings.length > 1 ? "s" : ""}`,
      description: "Potential credentials, private keys, or unignored .env references were detected.",
      actionHint: "Inspect the Secret & Hygiene tab for exact file paths and line numbers, then rotate affected keys.",
      impactPoints: secretPenalty,
    });
  }

  const hygieneCategory: CategoryScore = {
    id: "hygiene",
    label: "Hygiene & Security",
    score: hygieneScore,
    maxScore: 25,
    summary:
      secretFindings.length === 0
        ? "0 secrets flagged"
        : `${secretFindings.length} potential leak(s) flagged`,
    checks: [
      {
        label: ".gitignore present",
        passed: hasGitignore,
        detail: hasGitignore ? (ignoresEnv ? ".env rules included" : "Consider adding .env rule") : "Missing .gitignore",
      },
      {
        label: ".env.example template",
        passed: hasEnvExample || !needsEnvExample,
        detail: hasEnvExample
          ? ".env.example present"
          : needsEnvExample
            ? "Add .env.example for detected env vars"
            : "No env vars required",
      },
      {
        label: "Open-source LICENSE",
        passed: hasLicense,
        detail: repo.licenseName ?? (licensePath ? "LICENSE file found" : "Missing LICENSE"),
      },
      {
        label: "Zero leaked secrets",
        passed: secretFindings.length === 0,
        detail:
          secretFindings.length === 0
            ? "Clean across scanned text files"
            : `${secretFindings.length} issue(s) found`,
      },
    ],
  };

  // 3. Engineering & Quality (25 pts)
  let engScore = 0;
  const hasStructuredSrc = lowerPaths.some(
    (p) =>
      p.startsWith("src/") ||
      p.startsWith("app/") ||
      p.startsWith("lib/") ||
      p.startsWith("cmd/") ||
      p.startsWith("pkg/") ||
      p.includes("/src/")
  );
  const hasManifest = lowerPaths.some((p) =>
    [
      "package.json",
      "pom.xml",
      "build.gradle",
      "build.gradle.kts",
      "requirements.txt",
      "pyproject.toml",
      "cmakelists.txt",
      "makefile",
      "cargo.toml",
      "go.mod",
    ].includes(p.split("/").pop() ?? "")
  );
  const hasLintOrTypeConfig = lowerPaths.some((p) => {
    const base = p.split("/").pop() ?? "";
    return (
      base === "tsconfig.json" ||
      base.startsWith(".eslintrc") ||
      base.startsWith("eslint.config") ||
      base.startsWith(".prettierrc") ||
      base === "ruff.toml" ||
      base === ".flake8" ||
      base === "checkstyle.xml"
    );
  });

  if (hasStructuredSrc || repo.allPaths.length >= 4) engScore += 7;
  if (hasManifest) engScore += 6;
  if (stack.hasTests) engScore += 6;
  if (stack.hasCI || hasLintOrTypeConfig) engScore += 6;

  if (!stack.hasTests) {
    fixes.push({
      id: "missing-tests",
      severity: "medium",
      category: "engineering",
      title: "Add automated tests",
      description: "No test directory or test files were detected in the repository.",
      actionHint: "Add unit or integration tests (e.g. Vitest, Jest, Pytest, or JUnit) for core logic.",
      impactPoints: 6,
    });
  }
  if (!stack.hasCI) {
    fixes.push({
      id: "missing-ci",
      severity: "low",
      category: "engineering",
      title: "Add GitHub Actions CI workflow",
      description: "Automated lint/build/test checks signal production engineering discipline.",
      actionHint: "Create `.github/workflows/ci.yml` to run build and tests on every push.",
      impactPoints: 3,
    });
  }
  if (!hasManifest) {
    fixes.push({
      id: "missing-manifest",
      severity: "medium",
      category: "engineering",
      title: "Add dependency/build manifest",
      description: "No standard manifest (package.json, requirements.txt, pom.xml, etc.) was detected.",
      actionHint: "Include a dependency manifest so others can reproduce your environment reliably.",
      impactPoints: 6,
    });
  }

  const engCategory: CategoryScore = {
    id: "engineering",
    label: "Engineering & CI",
    score: engScore,
    maxScore: 25,
    summary: stack.primaryStack,
    checks: [
      {
        label: "Organized source layout",
        passed: hasStructuredSrc || repo.allPaths.length >= 4,
        detail: `${repo.allPaths.length} tracked path(s)`,
      },
      {
        label: "Dependency / build manifest",
        passed: hasManifest,
        detail: stack.packageManager ?? stack.buildTool ?? "No manifest detected",
      },
      {
        label: "Automated tests present",
        passed: stack.hasTests,
        detail: stack.hasTests ? "Test suite detected" : "No test files found",
      },
      {
        label: "CI or linter / type config",
        passed: stack.hasCI || hasLintOrTypeConfig,
        detail: stack.hasCI
          ? "CI workflow configured"
          : hasLintOrTypeConfig
            ? "Linter / TypeScript config found"
            : "No CI or linter config found",
      },
    ],
  };

  // 4. Activity & Polish (25 pts)
  let activityScore = 0;
  const hasDescription = Boolean(repo.description && repo.description.trim().length > 10);
  const commitCount = repo.commits.length;
  const recentThreshold = Date.now() - 180 * 24 * 60 * 60 * 1000;
  const latestCommitTime = repo.commits[0]?.date
    ? Date.parse(repo.commits[0].date)
    : repo.lastPushedAt
      ? Date.parse(repo.lastPushedAt)
      : NaN;
  const isRecentlyActive = !Number.isNaN(latestCommitTime) && latestCommitTime >= recentThreshold;
  const hasMeaningfulSize = repo.allPaths.length >= 5;
  const hasGoodCommitMessages = repo.commits.some(
    (c) => c.message.trim().length >= 10 && !/^initial commit$/i.test(c.message.trim())
  );

  if (hasDescription) activityScore += 6;
  if (commitCount >= 5) activityScore += 8;
  else if (commitCount >= 2) activityScore += 5;
  else if (commitCount === 1) activityScore += 2;
  if (hasMeaningfulSize) activityScore += 6;
  if (isRecentlyActive || hasGoodCommitMessages) activityScore += 5;

  if (!hasDescription) {
    fixes.push({
      id: "missing-repo-description",
      severity: "medium",
      category: "activity",
      title: "Add a clear repository description",
      description: "GitHub repository descriptions appear directly on pinned cards and search results.",
      actionHint: "Write a concise 1-sentence summary of what the project does and its main stack.",
      impactPoints: 6,
    });
  }
  if (commitCount < 3) {
    fixes.push({
      id: "low-commit-history",
      severity: "low",
      category: "activity",
      title: "Build consistent commit history",
      description: `Only ${commitCount} commit(s) detected. Iterative commits show real engineering workflow.`,
      actionHint: "Commit logical milestones with descriptive messages (e.g. feat:, fix:, docs:).",
      impactPoints: 4,
    });
  }

  const activityCategory: CategoryScore = {
    id: "activity",
    label: "Activity & Polish",
    score: activityScore,
    maxScore: 25,
    summary: `${commitCount} recent commit(s)`,
    checks: [
      {
        label: "Project description set",
        passed: hasDescription,
        detail: hasDescription ? "Concise summary present" : "Missing repo description",
      },
      {
        label: "Multi-commit history (5+)",
        passed: commitCount >= 5,
        detail: `${commitCount} commit(s) inspected`,
      },
      {
        label: "Non-trivial codebase (5+ files)",
        passed: hasMeaningfulSize,
        detail: `${repo.allPaths.length} file(s)/entries`,
      },
      {
        label: "Recent activity / clean commits",
        passed: isRecentlyActive || hasGoodCommitMessages,
        detail: isRecentlyActive ? "Updated within last 6 months" : "Stale or initial commit only",
      },
    ],
  };

  const overallScore = Math.max(
    0,
    Math.min(100, docScore + hygieneScore + engScore + activityScore)
  );
  const { grade, label: readinessLabel } = getGrade(overallScore);

  const severityRank: Record<ActionableFix["severity"], number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
  };
  fixes.sort(
    (a, b) =>
      severityRank[a.severity] - severityRank[b.severity] ||
      b.impactPoints - a.impactPoints
  );

  const generatedReadme = generateTailoredReadme(repo, stack, folderTree);

  return {
    id: crypto.randomUUID(),
    auditedAt: new Date().toISOString(),
    sourceType: repo.sourceType,
    target: repo.target,
    repoName: repo.name,
    fullName: repo.fullName,
    owner: repo.owner,
    description: repo.description,
    url: repo.url,
    isPrivate: repo.isPrivate,
    stars: repo.stars,
    forks: repo.forks,
    licenseName: repo.licenseName,
    defaultBranch: repo.defaultBranch,
    overallScore,
    grade,
    readinessLabel,
    categories: [docCategory, hygieneCategory, engCategory, activityCategory],
    fixes,
    secretFindings,
    hygieneSummary: {
      hasGitignore,
      ignoresEnv,
      hasEnvFile,
      hasEnvExample,
      hasLicense,
      hasReadme,
      filesScanned: repo.files.length,
      totalTreeEntries: repo.allPaths.length,
    },
    stack,
    folderTree,
    existingReadme: readmeFile?.content ?? null,
    generatedReadme,
    commits: repo.commits.slice(0, 10),
  };
}
