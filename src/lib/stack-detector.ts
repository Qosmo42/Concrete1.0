import { ScannedFile, StackDetection } from "./types";

interface PackageJsonShape {
  name?: string;
  description?: string;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

function findFile(files: ScannedFile[], suffix: string): ScannedFile | undefined {
  const lowerSuffix = suffix.toLowerCase();
  return files.find((f) => f.path.toLowerCase() === lowerSuffix || f.path.toLowerCase().endsWith(`/${lowerSuffix}`));
}

export function extractEnvVars(files: ScannedFile[]): string[] {
  const vars = new Set<string>();

  const envExample = files.find((f) => {
    const lower = f.path.toLowerCase();
    return lower.endsWith(".env.example") || lower.endsWith(".env.sample") || lower.endsWith(".env.template");
  });

  if (envExample) {
    for (const line of envExample.content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq > 0) {
        vars.add(trimmed.slice(0, eq).trim());
      }
    }
  }

  const envRefPattern = /(?:process\.env\.|os\.environ(?:\.get)?\(?\[?['"]|System\.getenv\(['"])([A-Z][A-Z0-9_]{2,})/g;
  for (const file of files) {
    envRefPattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = envRefPattern.exec(file.content)) !== null) {
      if (match[1] && match[1] !== "NODE_ENV") {
        vars.add(match[1]);
      }
    }
  }

  return Array.from(vars).slice(0, 12);
}

export function detectStack(
  allPaths: string[],
  files: ScannedFile[],
  languagesMap: Record<string, number>
): StackDetection {
  const lowerPaths = allPaths.map((p) => p.toLowerCase());
  const frameworks: string[] = [];
  const dependencies: string[] = [];

  const hasTests = lowerPaths.some(
    (p) =>
      p.includes("/test/") ||
      p.includes("/tests/") ||
      p.includes("/__tests__/") ||
      p.startsWith("test/") ||
      p.startsWith("tests/") ||
      p.endsWith(".test.ts") ||
      p.endsWith(".test.tsx") ||
      p.endsWith(".test.js") ||
      p.endsWith(".spec.ts") ||
      p.endsWith(".spec.js") ||
      p.endsWith("_test.py") ||
      p.endsWith("test.java") ||
      p.endsWith("_test.go")
  );

  const hasCI = lowerPaths.some(
    (p) => p.startsWith(".github/workflows/") || p === ".gitlab-ci.yml" || p === ".circleci/config.yml"
  );

  const hasDocker = lowerPaths.some(
    (p) => p === "dockerfile" || p.endsWith("/dockerfile") || p === "docker-compose.yml" || p === "docker-compose.yaml"
  );

  let primaryStack = "General Project";
  let packageManager: string | null = null;
  let buildTool: string | null = null;
  let installCommand = "# Install project dependencies";
  let devCommand = "# Run application";
  let buildCommand = "# Build project";
  let testCommand: string | null = hasTests ? "# Run tests" : null;

  const pkgFile = findFile(files, "package.json");
  let pkg: PackageJsonShape | null = null;
  if (pkgFile) {
    try {
      pkg = JSON.parse(pkgFile.content) as PackageJsonShape;
    } catch {
      pkg = null;
    }
  }

  const pomFile = findFile(files, "pom.xml");
  const gradleFile = findFile(files, "build.gradle") ?? findFile(files, "build.gradle.kts");
  const reqFile = findFile(files, "requirements.txt");
  const pyprojectFile = findFile(files, "pyproject.toml");
  const cmakeFile = findFile(files, "CMakeLists.txt");
  const cargoFile = findFile(files, "Cargo.toml");
  const goModFile = findFile(files, "go.mod");

  if (pkg) {
    const allDeps = {
      ...(pkg.dependencies ?? {}),
      ...(pkg.devDependencies ?? {}),
    };
    const depNames = Object.keys(allDeps);
    dependencies.push(...depNames.slice(0, 14));

    if (lowerPaths.includes("pnpm-lock.yaml")) packageManager = "pnpm";
    else if (lowerPaths.includes("yarn.lock")) packageManager = "yarn";
    else if (lowerPaths.includes("bun.lockb") || lowerPaths.includes("bun.lock")) packageManager = "bun";
    else packageManager = "npm";

    const runPrefix = packageManager === "npm" ? "npm run" : packageManager;
    installCommand = `${packageManager} install`;

    if (allDeps["next"]) {
      primaryStack = "Next.js";
      frameworks.push("Next.js", "React");
    } else if (allDeps["react"]) {
      primaryStack = "React";
      frameworks.push("React");
    } else if (allDeps["vue"]) {
      primaryStack = "Vue.js";
      frameworks.push("Vue.js");
    } else if (allDeps["express"] || allDeps["fastify"] || allDeps["@nestjs/core"]) {
      primaryStack = "Node.js API";
      if (allDeps["express"]) frameworks.push("Express");
      if (allDeps["fastify"]) frameworks.push("Fastify");
      if (allDeps["@nestjs/core"]) frameworks.push("NestJS");
    } else {
      primaryStack = "Node.js / JavaScript";
    }

    if (allDeps["typescript"] || lowerPaths.some((p) => p.endsWith(".ts") || p.endsWith(".tsx"))) {
      frameworks.push("TypeScript");
    }
    if (allDeps["tailwindcss"]) frameworks.push("Tailwind CSS");
    if (allDeps["prisma"] || allDeps["@prisma/client"]) frameworks.push("Prisma");
    if (allDeps["lucide-react"]) frameworks.push("Lucide Icons");
    if (allDeps["vite"]) {
      frameworks.push("Vite");
      buildTool = "Vite";
    }

    const scripts = pkg.scripts ?? {};
    devCommand = scripts.dev
      ? `${runPrefix} dev`
      : scripts.start
        ? `${packageManager} start`
        : "node index.js";
    buildCommand = scripts.build ? `${runPrefix} build` : "# No build script required";
    testCommand = scripts.test ? `${packageManager} test` : testCommand;
  } else if (pomFile || gradleFile || lowerPaths.some((p) => p.endsWith(".java"))) {
    primaryStack = "Java";
    const javaContent = `${pomFile?.content ?? ""}\n${gradleFile?.content ?? ""}\n${files
      .filter((f) => f.path.endsWith(".java"))
      .map((f) => f.content)
      .join("\n")}`;

    if (/javafx/i.test(javaContent)) {
      primaryStack = "Java / JavaFX";
      frameworks.push("JavaFX");
    } else if (/spring-boot/i.test(javaContent)) {
      primaryStack = "Java / Spring Boot";
      frameworks.push("Spring Boot");
    }

    if (pomFile) {
      buildTool = "Maven";
      packageManager = "Maven";
      frameworks.push("Maven");
      installCommand = "mvn clean install";
      devCommand = /javafx/i.test(javaContent) ? "mvn javafx:run" : "mvn spring-boot:run";
      buildCommand = "mvn package";
      testCommand = "mvn test";
    } else if (gradleFile) {
      buildTool = "Gradle";
      packageManager = "Gradle";
      frameworks.push("Gradle");
      installCommand = "./gradlew build";
      devCommand = "./gradlew run";
      buildCommand = "./gradlew build";
      testCommand = "./gradlew test";
    } else {
      buildTool = "javac";
      installCommand = "# Ensure JDK 17+ is installed";
      devCommand = "javac Main.java && java Main";
      buildCommand = "javac -d out src/**/*.java";
    }
  } else if (reqFile || pyprojectFile || lowerPaths.some((p) => p.endsWith(".py"))) {
    primaryStack = "Python";
    const pyText = `${reqFile?.content ?? ""}\n${pyprojectFile?.content ?? ""}`;
    const pyDeps = (reqFile?.content ?? "")
      .split(/\r?\n/)
      .map((l) => l.trim().split(/[=<>!~]/)[0]?.trim())
      .filter((l) => Boolean(l) && !l.startsWith("#"));
    dependencies.push(...pyDeps.slice(0, 12));

    if (/fastapi/i.test(pyText)) {
      primaryStack = "Python / FastAPI";
      frameworks.push("FastAPI");
      devCommand = "uvicorn main:app --reload";
    } else if (/django/i.test(pyText)) {
      primaryStack = "Python / Django";
      frameworks.push("Django");
      devCommand = "python manage.py runserver";
    } else if (/flask/i.test(pyText)) {
      primaryStack = "Python / Flask";
      frameworks.push("Flask");
      devCommand = "flask run";
    } else {
      devCommand = "python main.py";
    }

    packageManager = pyprojectFile && /poetry/i.test(pyprojectFile.content) ? "Poetry" : "pip";
    installCommand =
      packageManager === "Poetry"
        ? "poetry install"
        : reqFile
          ? "pip install -r requirements.txt"
          : "pip install -e .";
    buildCommand = "# Python interpreted runtime (no compile step)";
    testCommand = hasTests || /pytest/i.test(pyText) ? "pytest" : null;
  } else if (cmakeFile || lowerPaths.some((p) => /\.(c|cpp|cc|cxx|h|hpp)$/.test(p))) {
    const hasCpp = lowerPaths.some((p) => /\.(cpp|cc|cxx|hpp)$/.test(p));
    primaryStack = hasCpp ? "C++" : "C";
    if (cmakeFile) {
      buildTool = "CMake";
      frameworks.push("CMake");
      installCommand = "cmake -B build -S .";
      buildCommand = "cmake --build build";
      devCommand = "./build/app";
      testCommand = "ctest --test-dir build";
    } else if (lowerPaths.includes("makefile")) {
      buildTool = "Make";
      frameworks.push("Make");
      installCommand = "# Ensure GCC/Clang and Make are installed";
      buildCommand = "make";
      devCommand = "./main";
    } else {
      buildTool = hasCpp ? "g++" : "gcc";
      installCommand = "# Ensure GCC/Clang is installed";
      buildCommand = hasCpp ? "g++ -std=c++17 main.cpp -o app" : "gcc main.c -o app";
      devCommand = "./app";
    }
  } else if (cargoFile) {
    primaryStack = "Rust";
    packageManager = "Cargo";
    buildTool = "Cargo";
    frameworks.push("Rust", "Cargo");
    installCommand = "cargo fetch";
    devCommand = "cargo run";
    buildCommand = "cargo build --release";
    testCommand = "cargo test";
  } else if (goModFile) {
    primaryStack = "Go";
    packageManager = "Go Modules";
    buildTool = "go";
    frameworks.push("Go");
    installCommand = "go mod download";
    devCommand = "go run .";
    buildCommand = "go build ./...";
    testCommand = "go test ./...";
  } else if (lowerPaths.some((p) => p.endsWith(".html"))) {
    primaryStack = "HTML / CSS / JS";
    frameworks.push("Static Web");
    installCommand = "# No build dependencies required";
    devCommand = "npx serve .";
    buildCommand = "# Static assets ready to deploy";
  }

  if (hasDocker) frameworks.push("Docker");
  if (hasCI) frameworks.push("GitHub Actions");

  const detectedLanguages = Object.keys(languagesMap);
  if (detectedLanguages.length === 0) {
    const extLangMap: Record<string, string> = {
      ".ts": "TypeScript",
      ".tsx": "TypeScript",
      ".js": "JavaScript",
      ".jsx": "JavaScript",
      ".py": "Python",
      ".java": "Java",
      ".cpp": "C++",
      ".c": "C",
      ".go": "Go",
      ".rs": "Rust",
      ".html": "HTML",
      ".css": "CSS",
    };
    const inferred = new Set<string>();
    for (const p of lowerPaths) {
      const dot = p.lastIndexOf(".");
      if (dot !== -1) {
        const ext = p.slice(dot);
        if (extLangMap[ext]) inferred.add(extLangMap[ext]);
      }
    }
    detectedLanguages.push(...inferred);
  }

  return {
    primaryStack,
    frameworks: Array.from(new Set(frameworks)),
    languages: detectedLanguages.slice(0, 6),
    packageManager,
    buildTool,
    hasTests,
    hasCI,
    hasDocker,
    installCommand,
    devCommand,
    buildCommand,
    testCommand,
    dependencies,
    envVars: extractEnvVars(files),
  };
}

interface TreeNode {
  name: string;
  children: Map<string, TreeNode>;
  isFile: boolean;
}

export function buildAsciiTree(allPaths: string[], rootName: string, maxLines = 36): string {
  const root: TreeNode = { name: rootName, children: new Map(), isFile: false };

  const sortedPaths = [...allPaths]
    .filter((p) => !p.startsWith(".git/") && p !== ".git")
    .sort((a, b) => a.localeCompare(b));

  for (const rawPath of sortedPaths) {
    const parts = rawPath.split("/").filter(Boolean).slice(0, 3);
    let current = root;
    parts.forEach((part, index) => {
      const isFile = index === parts.length - 1 && rawPath.split("/").length <= 3 && part.includes(".");
      if (!current.children.has(part)) {
        current.children.set(part, {
          name: part,
          children: new Map(),
          isFile,
        });
      }
      current = current.children.get(part)!;
    });
  }

  const lines: string[] = [`${rootName}/`];

  function render(node: TreeNode, prefix: string) {
    if (lines.length >= maxLines) return;
    const entries = Array.from(node.children.values()).sort((a, b) => {
      if (a.children.size > 0 && b.children.size === 0) return -1;
      if (a.children.size === 0 && b.children.size > 0) return 1;
      return a.name.localeCompare(b.name);
    });

    entries.forEach((entry, idx) => {
      if (lines.length >= maxLines) return;
      const isLast = idx === entries.length - 1;
      const branch = isLast ? "└── " : "├── ";
      const suffix = entry.children.size > 0 ? "/" : "";
      lines.push(`${prefix}${branch}${entry.name}${suffix}`);
      if (entry.children.size > 0) {
        render(entry, `${prefix}${isLast ? "    " : "│   "}`);
      }
    });
  }

  render(root, "");
  if (allPaths.length > maxLines) {
    lines.push("└── ...");
  }

  return lines.join("\n");
}
