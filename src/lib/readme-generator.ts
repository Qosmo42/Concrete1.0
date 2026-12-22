import { NormalizedRepoData, StackDetection } from "./types";

function badgeSlug(label: string): string {
  return encodeURIComponent(label.replace(/-/g, "--").replace(/\s+/g, "_"));
}

function getBadges(repo: NormalizedRepoData, stack: StackDetection): string[] {
  const badges: string[] = [];

  if (stack.primaryStack.includes("Next.js")) {
    badges.push("![Next.js](https://img.shields.io/badge/Next.js-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)");
  }
  if (stack.frameworks.includes("React") && !stack.primaryStack.includes("Next.js")) {
    badges.push("![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)");
  }
  if (stack.frameworks.includes("TypeScript")) {
    badges.push("![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)");
  }
  if (stack.frameworks.includes("Tailwind CSS")) {
    badges.push("![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)");
  }
  if (stack.primaryStack.includes("JavaFX")) {
    badges.push("![JavaFX](https://img.shields.io/badge/JavaFX-ED8B00?style=for-the-badge&logo=openjdk&logoColor=white)");
  } else if (stack.primaryStack.includes("Java")) {
    badges.push("![Java](https://img.shields.io/badge/Java-ED8B00?style=for-the-badge&logo=openjdk&logoColor=white)");
  }
  if (stack.primaryStack.includes("Python")) {
    badges.push("![Python](https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=python&logoColor=white)");
  }
  if (stack.primaryStack === "C++" || stack.primaryStack === "C") {
    badges.push(`![${stack.primaryStack}](https://img.shields.io/badge/${badgeSlug(stack.primaryStack)}-00599C?style=for-the-badge&logo=cplusplus&logoColor=white)`);
  }
  if (stack.primaryStack === "Rust") {
    badges.push("![Rust](https://img.shields.io/badge/Rust-000000?style=for-the-badge&logo=rust&logoColor=white)");
  }
  if (stack.primaryStack === "Go") {
    badges.push("![Go](https://img.shields.io/badge/Go-00ADD8?style=for-the-badge&logo=go&logoColor=white)");
  }
  if (stack.hasDocker) {
    badges.push("![Docker](https://img.shields.io/badge/Docker-2496ED?style=for-the-badge&logo=docker&logoColor=white)");
  }

  const licenseLabel = repo.licenseName ?? "MIT";
  badges.push(`![License](https://img.shields.io/badge/License-${badgeSlug(licenseLabel)}-22c55e?style=for-the-badge)`);

  return badges.slice(0, 5);
}

function inferFeatures(repo: NormalizedRepoData, stack: StackDetection): string[] {
  const features: string[] = [];
  const paths = repo.allPaths.map((p) => p.toLowerCase());

  if (stack.primaryStack.includes("Next.js")) {
    features.push("Modern **Next.js App Router** architecture with server and client components");
  } else if (stack.primaryStack.includes("JavaFX")) {
    features.push("Desktop GUI built with **JavaFX** and structured scene/controller separation");
  } else if (stack.primaryStack.includes("Python")) {
    features.push(`Clean **${stack.primaryStack}** application structure ready for local or cloud execution`);
  } else {
    features.push(`Structured **${stack.primaryStack}** codebase designed for maintainability`);
  }

  if (paths.some((p) => p.includes("/api/") || p.includes("routes") || p.includes("controller"))) {
    features.push("Modular API / controller endpoints for clean separation of concerns");
  }
  if (stack.frameworks.includes("Tailwind CSS")) {
    features.push("Responsive, utility-first UI powered by **Tailwind CSS**");
  }
  if (stack.envVars.length > 0) {
    features.push("Environment-driven configuration keeping credentials outside source control");
  }
  if (stack.hasTests) {
    features.push("Automated test suite to verify core application behavior");
  }
  if (stack.hasCI) {
    features.push("Continuous Integration pipeline configured for automated checks");
  }
  if (stack.dependencies.length > 0) {
    features.push(`Integrates key libraries including ${stack.dependencies.slice(0, 4).map((d) => `\`${d}\``).join(", ")}`);
  }

  return features;
}

export function generateTailoredReadme(
  repo: NormalizedRepoData,
  stack: StackDetection,
  folderTree: string
): string {
  const title = repo.name
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());

  const description =
    repo.description?.trim() ||
    `A ${stack.primaryStack} project (${repo.name}) built with clean architecture, developer-friendly tooling, and reproducible setup.`;

  const cloneUrl =
    repo.url && repo.url.startsWith("http")
      ? `${repo.url.replace(/\/$/, "")}.git`
      : `https://github.com/${repo.owner || "your-username"}/${repo.name}.git`;

  const badges = getBadges(repo, stack).join(" ");
  const features = inferFeatures(repo, stack)
    .map((f) => `- ${f}`)
    .join("\n");

  const techRows = [
    `| **Primary Stack** | ${stack.primaryStack} |`,
    stack.frameworks.length > 0
      ? `| **Frameworks & Tools** | ${stack.frameworks.join(", ")} |`
      : null,
    stack.languages.length > 0
      ? `| **Languages** | ${stack.languages.join(", ")} |`
      : null,
    stack.packageManager
      ? `| **Package / Build Manager** | ${stack.packageManager} |`
      : null,
  ]
    .filter(Boolean)
    .join("\n");

  const envSection =
    stack.envVars.length > 0
      ? `\n## Environment Variables\n\nCreate a \`.env\` (or \`.env.local\`) file from \`.env.example\` and configure:\n\n| Variable | Description |\n| --- | --- |\n${stack.envVars
          .map((key) => `| \`${key}\` | Required configuration value for \`${key}\` |`)
          .join("\n")}\n`
      : "";

  const testStep = stack.testCommand
    ? `\n### 4. Run Tests\n\n\`\`\`bash\n${stack.testCommand}\n\`\`\`\n`
    : "";

  const buildStep =
    stack.buildCommand && !stack.buildCommand.startsWith("#")
      ? `\n### Build for Production\n\n\`\`\`bash\n${stack.buildCommand}\n\`\`\`\n`
      : "";

  const prereq =
    stack.primaryStack.includes("Java")
      ? "JDK 17+ and Maven/Gradle"
      : stack.primaryStack.includes("Python")
        ? "Python 3.10+ and pip"
        : stack.primaryStack === "C++" || stack.primaryStack === "C"
          ? "GCC/Clang and CMake/Make"
          : stack.primaryStack === "Rust"
            ? "Rust toolchain (rustup & cargo)"
            : stack.primaryStack === "Go"
              ? "Go 1.21+"
              : "Node.js 18+ and npm";

  return `# ${title}

${badges}

> ${description}

## Overview

**${repo.name}** is a ${stack.primaryStack} project engineered with a focus on clean structure, reliability, and clear developer ergonomics.

## Key Features

${features}

## Tech Stack

| Layer | Technology |
| --- | --- |
${techRows}

## Getting Started

### Prerequisites

- ${prereq}
- Git

### 1. Clone the Repository

\`\`\`bash
git clone ${cloneUrl}
cd ${repo.name}
\`\`\`

### 2. Install Dependencies

\`\`\`bash
${stack.installCommand}
\`\`\`
${
  stack.envVars.length > 0
    ? `\n### Configure Environment\n\n\`\`\`bash\ncp .env.example .env\n\`\`\`\n`
    : ""
}
### 3. Run Locally

\`\`\`bash
${stack.devCommand}
\`\`\`
${buildStep}${testStep}${envSection}
## Project Structure

\`\`\`text
${folderTree}
\`\`\`

## Screenshots / Demo

> _Add screenshots, GIFs, or a live deployment link here to make your portfolio stand out._

## Contributing

1. Fork the repository
2. Create a feature branch (\`git checkout -b feat/amazing-feature\`)
3. Commit your changes (\`git commit -m "feat: add amazing feature"\`)
4. Push to the branch (\`git push origin feat/amazing-feature\`)
5. Open a Pull Request

## License

${repo.licenseName ? `Distributed under the **${repo.licenseName}** License. See \`LICENSE\` for details.` : "No license file detected yet. Consider adding an `MIT` `LICENSE` file for open-source clarity."}
`;
}
