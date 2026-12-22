import { execFile } from "child_process";
import fs from "fs/promises";
import path from "path";
import { promisify } from "util";
import { CommitSummary, NormalizedRepoData, ScannedFile } from "./types";

const execFileAsync = promisify(execFile);

const IGNORED_DIRS = new Set([
  ".git",
  "node_modules",
  ".next",
  "dist",
  "build",
  "out",
  "target",
  "__pycache__",
  ".venv",
  "venv",
  ".idea",
  ".vscode",
  "coverage",
  ".turbo",
]);

const BINARY_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".ico",
  ".svg",
  ".pdf",
  ".zip",
  ".tar",
  ".gz",
  ".jar",
  ".class",
  ".exe",
  ".dll",
  ".so",
  ".dylib",
  ".woff",
  ".woff2",
  ".ttf",
  ".eot",
  ".mp4",
  ".mp3",
  ".db",
  ".sqlite",
  ".lockb",
]);

const EXT_TO_LANG: Record<string, string> = {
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
  ".css": "CSS",
  ".html": "HTML",
};

function isBinaryPath(filePath: string): boolean {
  const lower = filePath.toLowerCase();
  const dot = lower.lastIndexOf(".");
  if (dot === -1) return false;
  return BINARY_EXTENSIONS.has(lower.slice(dot));
}

async function readLocalCommits(rootDir: string): Promise<CommitSummary[]> {
  try {
    const { stdout } = await execFileAsync(
      "git",
      ["log", "-n", "20", "--format=%h%x1f%s%x1f%an%x1f%aI"],
      { cwd: rootDir, timeout: 4000 }
    );
    return stdout
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const [sha, message, author, date] = line.split("\x1f");
        return {
          sha: sha ?? "",
          message: message ?? "",
          author: author ?? "Local Author",
          date: date ?? "",
        };
      });
  } catch {
    return [];
  }
}

async function readGitRemoteInfo(rootDir: string): Promise<{ owner: string; url: string | null; branch: string }> {
  let owner = "local-workspace";
  let url: string | null = null;
  let branch = "main";

  try {
    const { stdout: remoteOut } = await execFileAsync(
      "git",
      ["config", "--get", "remote.origin.url"],
      { cwd: rootDir, timeout: 3000 }
    );
    const rawUrl = remoteOut.trim();
    const ghMatch = rawUrl.match(/github\.com[:/]([^/]+)\/([^/.]+)(?:\.git)?$/i);
    if (ghMatch) {
      owner = ghMatch[1];
      url = `https://github.com/${ghMatch[1]}/${ghMatch[2]}`;
    }
  } catch {
    // ignore if no git remote
  }

  try {
    const { stdout: branchOut } = await execFileAsync(
      "git",
      ["rev-parse", "--abbrev-ref", "HEAD"],
      { cwd: rootDir, timeout: 3000 }
    );
    if (branchOut.trim()) branch = branchOut.trim();
  } catch {
    // ignore
  }

  return { owner, url, branch };
}

export async function loadLocalRepo(dirInput: string): Promise<NormalizedRepoData> {
  const resolved = path.resolve(dirInput.trim());

  let stat;
  try {
    stat = await fs.stat(resolved);
  } catch {
    throw new Error(`Local folder not found: "${resolved}"`);
  }

  if (!stat.isDirectory()) {
    throw new Error(`Path is not a directory: "${resolved}"`);
  }

  const allPaths: string[] = [];
  const files: ScannedFile[] = [];
  const languages: Record<string, number> = {};

  const MAX_PATHS = 2000;
  const MAX_READ_FILES = 140;
  const MAX_FILE_BYTES = 200_000;

  async function walk(currentDir: string, relPrefix: string) {
    if (allPaths.length >= MAX_PATHS) return;
    const entries = await fs.readdir(currentDir, { withFileTypes: true });

    for (const entry of entries) {
      if (allPaths.length >= MAX_PATHS) break;
      if (IGNORED_DIRS.has(entry.name)) continue;

      const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      const absPath = path.join(currentDir, entry.name);

      if (entry.isDirectory()) {
        await walk(absPath, relPath);
      } else if (entry.isFile()) {
        allPaths.push(relPath);

        const ext = path.extname(entry.name).toLowerCase();
        if (EXT_TO_LANG[ext]) {
          languages[EXT_TO_LANG[ext]] = (languages[EXT_TO_LANG[ext]] ?? 0) + 1;
        }

        if (files.length < MAX_READ_FILES && !isBinaryPath(entry.name)) {
          try {
            const fileStat = await fs.stat(absPath);
            if (fileStat.size <= MAX_FILE_BYTES) {
              const content = await fs.readFile(absPath, "utf8");
              if (!content.includes("\u0000")) {
                files.push({ path: relPath, content, size: fileStat.size });
              }
            }
          } catch {
            // skip unreadable files
          }
        }
      }
    }
  }

  await walk(resolved, "");

  const [commits, gitInfo] = await Promise.all([
    readLocalCommits(resolved),
    readGitRemoteInfo(resolved),
  ]);

  let description: string | null = null;
  const pkgFile = files.find((f) => f.path.toLowerCase() === "package.json");
  if (pkgFile) {
    try {
      const parsed = JSON.parse(pkgFile.content) as { description?: string };
      if (parsed.description?.trim()) {
        description = parsed.description.trim();
      }
    } catch {
      // ignore
    }
  }

  const licenseFile = files.find((f) => /^license(\.md|\.txt)?$/i.test(f.path));
  let licenseName: string | null = null;
  if (licenseFile) {
    if (/mit license/i.test(licenseFile.content)) licenseName = "MIT";
    else if (/apache license/i.test(licenseFile.content)) licenseName = "Apache-2.0";
    else if (/gnu general public/i.test(licenseFile.content)) licenseName = "GPL";
    else licenseName = "Custom";
  }

  const repoName = path.basename(resolved);
  const primaryLanguage =
    Object.entries(languages).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  return {
    sourceType: "local",
    target: resolved,
    name: repoName,
    fullName: gitInfo.owner !== "local-workspace" ? `${gitInfo.owner}/${repoName}` : repoName,
    owner: gitInfo.owner,
    description,
    url: gitInfo.url,
    homepage: null,
    defaultBranch: gitInfo.branch,
    isPrivate: true,
    stars: 0,
    forks: 0,
    topics: [],
    licenseName,
    primaryLanguage,
    languages,
    allPaths,
    files,
    commits,
    lastPushedAt: commits[0]?.date ?? null,
  };
}
