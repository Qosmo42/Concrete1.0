import {
  CommitSummary,
  NextBuildSuggestion,
  NormalizedRepoData,
  ProfileAuditResult,
  ProfileRepoCandidate,
  ScannedFile,
} from "./types";

const TEXT_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".json",
  ".md",
  ".txt",
  ".yml",
  ".yaml",
  ".toml",
  ".xml",
  ".py",
  ".java",
  ".c",
  ".cpp",
  ".h",
  ".hpp",
  ".go",
  ".rs",
  ".css",
  ".scss",
  ".html",
  ".sql",
  ".sh",
  ".env",
  ".example",
  ".properties",
  ".gradle",
]);

const PRIORITY_FILENAMES = new Set([
  "readme.md",
  "readme",
  "readme.txt",
  ".gitignore",
  ".env",
  ".env.local",
  ".env.example",
  ".env.sample",
  ".env.template",
  "license",
  "license.md",
  "license.txt",
  "package.json",
  "tsconfig.json",
  "requirements.txt",
  "pyproject.toml",
  "pom.xml",
  "build.gradle",
  "build.gradle.kts",
  "cmakelists.txt",
  "makefile",
  "cargo.toml",
  "go.mod",
  "dockerfile",
  "docker-compose.yml",
]);

function getGithubHeaders(raw = false): HeadersInit {
  const token = process.env.GITHUB_TOKEN?.trim();
  const headers: Record<string, string> = {
    Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
    "User-Agent": "RepoLens-Auditor/1.0",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export function isGithubTokenConfigured(): boolean {
  return Boolean(process.env.GITHUB_TOKEN?.trim());
}

export function parseGithubRepoInput(input: string): { owner: string; repo: string } | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Reject obvious local filesystem paths
  if (/^[a-zA-Z]:[\\/]/.test(trimmed) || trimmed.startsWith("/") || trimmed.startsWith("./") || trimmed.startsWith("../")) {
    return null;
  }

  const urlMatch = trimmed.match(
    /^(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:\/.*)?$/i
  );
  if (urlMatch) {
    return { owner: urlMatch[1], repo: urlMatch[2] };
  }

  const slugMatch = trimmed.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?$/);
  if (slugMatch) {
    return { owner: slugMatch[1], repo: slugMatch[2] };
  }

  return null;
}

function isLikelyTextPath(filePath: string): boolean {
  const lower = filePath.toLowerCase();
  const base = lower.split("/").pop() ?? "";
  if (PRIORITY_FILENAMES.has(base) || base.startsWith(".env")) return true;
  const dotIdx = base.lastIndexOf(".");
  if (dotIdx === -1) return false;
  return TEXT_EXTENSIONS.has(base.slice(dotIdx));
}

async function fetchGithubJson<T>(url: string): Promise<{ ok: true; data: T } | { ok: false; status: number; message: string }> {
  const res = await fetch(url, {
    headers: getGithubHeaders(false),
    cache: "no-store",
  });

  if (!res.ok) {
    let apiMessage = res.statusText;
    try {
      const body = (await res.json()) as { message?: string };
      if (body?.message) apiMessage = body.message;
    } catch {
      // ignore json parse error
    }
    return { ok: false, status: res.status, message: apiMessage };
  }

  const data = (await res.json()) as T;
  return { ok: true, data };
}

async function fetchGithubRawFile(
  owner: string,
  repo: string,
  filePath: string,
  ref: string
): Promise<string | null> {
  const encodedPath = filePath
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(ref)}`;

  try {
    const res = await fetch(url, {
      headers: getGithubHeaders(true),
      cache: "no-store",
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

interface GithubRepoResponse {
  name: string;
  full_name: string;
  description: string | null;
  html_url: string;
  homepage: string | null;
  default_branch: string;
  private: boolean;
  stargazers_count: number;
  forks_count: number;
  topics?: string[];
  language: string | null;
  pushed_at: string | null;
  license?: { spdx_id?: string | null; name?: string | null } | null;
  owner: { login: string };
}

interface GithubTreeResponse {
  tree: { path: string; type: "blob" | "tree"; size?: number }[];
}

interface GithubCommitResponse {
  sha: string;
  commit: {
    message: string;
    author?: { name?: string; date?: string };
  };
}

export async function loadGithubRepo(input: string): Promise<NormalizedRepoData> {
  const parsed = parseGithubRepoInput(input);
  if (!parsed) {
    throw new Error("Invalid GitHub repository format. Use `owner/repo` or `https://github.com/owner/repo`.");
  }

  const { owner, repo } = parsed;
  const repoRes = await fetchGithubJson<GithubRepoResponse>(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`
  );

  if (!repoRes.ok) {
    if (repoRes.status === 404) {
      const hint = isGithubTokenConfigured()
        ? "Verify the owner/repo spelling and token permissions."
        : "If this repository is private, add GITHUB_TOKEN to .env.local or test a local folder path.";
      throw new Error(`Repository "${owner}/${repo}" was not found or is private. ${hint}`);
    }
    if (repoRes.status === 403 || repoRes.status === 429) {
      throw new Error(
        `GitHub API rate limit reached (${repoRes.message}). Add an optional GITHUB_TOKEN to .env.local for 5,000 req/hr.`
      );
    }
    throw new Error(`GitHub API error (${repoRes.status}): ${repoRes.message}`);
  }

  const meta = repoRes.data;
  const branch = meta.default_branch || "main";

  const [langsRes, commitsRes, treeRes] = await Promise.all([
    fetchGithubJson<Record<string, number>>(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/languages`
    ),
    fetchGithubJson<GithubCommitResponse[]>(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits?per_page=20`
    ),
    fetchGithubJson<GithubTreeResponse>(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(branch)}?recursive=1`
    ),
  ]);

  const commits: CommitSummary[] = commitsRes.ok
    ? commitsRes.data.map((c) => ({
        sha: c.sha.slice(0, 7),
        message: c.commit.message.split(/\r?\n/)[0] ?? "",
        author: c.commit.author?.name ?? "Unknown",
        date: c.commit.author?.date ?? "",
      }))
    : [];

  const treeEntries = treeRes.ok ? treeRes.data.tree : [];
  const allPaths = treeEntries
    .filter((entry) => entry.type === "blob")
    .map((entry) => entry.path);

  const candidateBlobs = treeEntries.filter(
    (entry) =>
      entry.type === "blob" &&
      (entry.size ?? 0) <= 120_000 &&
      isLikelyTextPath(entry.path)
  );

  const priorityBlobs: typeof candidateBlobs = [];
  const regularBlobs: typeof candidateBlobs = [];

  for (const blob of candidateBlobs) {
    const base = blob.path.split("/").pop()?.toLowerCase() ?? "";
    if (
      PRIORITY_FILENAMES.has(base) ||
      base.startsWith(".env") ||
      blob.path.toLowerCase().startsWith(".github/workflows/")
    ) {
      priorityBlobs.push(blob);
    } else {
      regularBlobs.push(blob);
    }
  }

  // Cap GitHub API raw content fetches to stay fast and rate-limit friendly
  const filesToFetch = [...priorityBlobs, ...regularBlobs.slice(0, 26)].slice(0, 36);

  const files: ScannedFile[] = [];
  const batchSize = 8;
  for (let i = 0; i < filesToFetch.length; i += batchSize) {
    const chunk = filesToFetch.slice(i, i + batchSize);
    const results = await Promise.all(
      chunk.map(async (item) => {
        const content = await fetchGithubRawFile(owner, repo, item.path, branch);
        if (content === null) return null;
        return { path: item.path, content, size: item.size };
      })
    );
    for (const r of results) {
      if (r) files.push(r);
    }
  }

  const licenseName =
    meta.license?.spdx_id && meta.license.spdx_id !== "NOASSERTION"
      ? meta.license.spdx_id
      : meta.license?.name ?? null;

  return {
    sourceType: "github",
    target: `${owner}/${repo}`,
    name: meta.name,
    fullName: meta.full_name,
    owner: meta.owner.login,
    description: meta.description,
    url: meta.html_url,
    homepage: meta.homepage,
    defaultBranch: branch,
    isPrivate: meta.private,
    stars: meta.stargazers_count,
    forks: meta.forks_count,
    topics: meta.topics ?? [],
    licenseName,
    primaryLanguage: meta.language,
    languages: langsRes.ok ? langsRes.data : {},
    allPaths,
    files,
    commits,
    lastPushedAt: meta.pushed_at,
  };
}

interface GithubUserResponse {
  login: string;
  name: string | null;
  avatar_url: string;
  bio: string | null;
  location: string | null;
  blog: string | null;
  html_url: string;
  public_repos: number;
  followers: number;
  following: number;
}

interface GithubUserRepoItem {
  name: string;
  full_name: string;
  html_url: string;
  description: string | null;
  language: string | null;
  stargazers_count: number;
  forks_count: number;
  fork: boolean;
  updated_at: string;
  pushed_at: string;
  topics?: string[];
}

export async function auditGithubProfile(usernameInput: string): Promise<ProfileAuditResult> {
  const cleanUser = usernameInput
    .trim()
    .replace(/^https?:\/\/(?:www\.)?github\.com\//i, "")
    .replace(/\/.*$/, "")
    .replace(/^@/, "");

  if (!cleanUser) {
    throw new Error("Please enter a GitHub username.");
  }

  const userRes = await fetchGithubJson<GithubUserResponse>(
    `https://api.github.com/users/${encodeURIComponent(cleanUser)}`
  );

  if (!userRes.ok) {
    if (userRes.status === 404) {
      throw new Error(`GitHub user "${cleanUser}" was not found.`);
    }
    throw new Error(`GitHub API error (${userRes.status}): ${userRes.message}`);
  }

  const user = userRes.data;
  const reposRes = await fetchGithubJson<GithubUserRepoItem[]>(
    `https://api.github.com/users/${encodeURIComponent(cleanUser)}/repos?per_page=100&sort=updated`
  );
  const repos = reposRes.ok ? reposRes.data : [];

  // Check special profile README repo: username/username
  const profileReadmeContent = await fetchGithubRawFile(
    cleanUser,
    cleanUser,
    "README.md",
    "main"
  ) ?? (await fetchGithubRawFile(cleanUser, cleanUser, "README.md", "master"));

  const hasProfileReadmeRepo = Boolean(profileReadmeContent && profileReadmeContent.trim().length > 0);
  const profileReadmeLength = profileReadmeContent?.trim().length ?? 0;

  const nonForkRepos = repos.filter((r) => !r.fork && r.name.toLowerCase() !== cleanUser.toLowerCase());

  const langCounts = new Map<string, number>();
  for (const r of nonForkRepos) {
    if (r.language) {
      langCounts.set(r.language, (langCounts.get(r.language) ?? 0) + 1);
    }
  }
  const languageDistribution = Array.from(langCounts.entries())
    .map(([language, count]) => ({ language, count }))
    .sort((a, b) => b.count - a.count);

  const pinnedCandidates: ProfileRepoCandidate[] = nonForkRepos
    .map((r) => {
      const hasDescription = Boolean(r.description && r.description.trim().length > 10);
      const hasTopics = Boolean(r.topics && r.topics.length >= 2);
      const recentBonus =
        Date.now() - Date.parse(r.pushed_at || r.updated_at) < 180 * 24 * 60 * 60 * 1000 ? 20 : 5;
      const pinScore =
        (hasDescription ? 30 : 0) +
        (hasTopics ? 15 : 0) +
        (r.language ? 15 : 0) +
        Math.min(20, r.stargazers_count * 4 + r.forks_count * 3) +
        recentBonus;

      const quickWins: string[] = [];
      if (!hasDescription) quickWins.push("Add a concise 1-line repo description");
      if (!hasTopics) quickWins.push("Add 3–5 GitHub topic tags");
      if (r.stargazers_count === 0) quickWins.push("Add screenshots & live demo link in README");

      return {
        name: r.name,
        fullName: r.full_name,
        htmlUrl: r.html_url,
        description: r.description,
        language: r.language,
        stars: r.stargazers_count,
        forks: r.forks_count,
        updatedAt: r.pushed_at || r.updated_at,
        hasDescription,
        hasTopics,
        pinScore,
        quickWins,
      };
    })
    .sort((a, b) => b.pinScore - a.pinScore)
    .slice(0, 6);

  const langsLower = new Set(languageDistribution.map((l) => l.language.toLowerCase()));
  const nextBuildSuggestions: NextBuildSuggestion[] = [];

  if (!langsLower.has("typescript") && !langsLower.has("javascript")) {
    nextBuildSuggestions.push({
      title: "Full-Stack Web App with Auth & Database",
      why: "Shows recruiters end-to-end product engineering, API design, and deployment.",
      suggestedStack: "Next.js, TypeScript, Tailwind CSS, SQLite / PostgreSQL",
      impact: "High Recruiter Signal",
    });
  }
  if (!langsLower.has("python") && !langsLower.has("go") && !langsLower.has("rust")) {
    nextBuildSuggestions.push({
      title: "Developer CLI / Automation Tool",
      why: "Compact CLI utilities with unit tests and CI demonstrate strong systems thinking.",
      suggestedStack: "Python or Go + GitHub Actions + Pytest/Go Test",
      impact: "Standout Engineering Craft",
    });
  }
  if (nonForkRepos.length < 4) {
    nextBuildSuggestions.push({
      title: "Real-Time Data Dashboard or API Service",
      why: "Rounds out a 2–5 repo student portfolio with measurable architecture and clean docs.",
      suggestedStack: "FastAPI / Node.js + REST/WebSockets + Docker",
      impact: "Balances Portfolio Depth",
    });
  }
  nextBuildSuggestions.push({
    title: "Open-Source Utility with CI & Benchmarks",
    why: "Even a focused 500-line library with badges, tests, and a clean README outperforms half-finished clones.",
    suggestedStack: "Your strongest language + Automated Tests + GitHub Actions",
    impact: "Quality Over Quantity",
  });

  const reposWithDesc = nonForkRepos.filter((r) => r.description && r.description.trim().length > 0).length;

  const checklist = [
    {
      id: "profile-readme",
      label: `Profile README repo (${user.login}/${user.login})`,
      passed: hasProfileReadmeRepo,
      detail: hasProfileReadmeRepo
        ? `Found (${profileReadmeLength} chars)`
        : `Create a public repo named ${user.login} with a README.md`,
    },
    {
      id: "bio-set",
      label: "Developer bio & focus area",
      passed: Boolean(user.bio && user.bio.trim().length > 5),
      detail: user.bio ? user.bio : "Add your university, stack, and what you're building",
    },
    {
      id: "repo-descriptions",
      label: "Descriptions on public repositories",
      passed: nonForkRepos.length > 0 && reposWithDesc >= Math.min(3, nonForkRepos.length),
      detail: `${reposWithDesc}/${nonForkRepos.length} original repos have descriptions`,
    },
    {
      id: "pin-worthy",
      label: "At least 3–4 pin-worthy original repos",
      passed: nonForkRepos.length >= 3,
      detail: `${nonForkRepos.length} original public repo(s) found`,
    },
    {
      id: "portfolio-link",
      label: "Website / LinkedIn / portfolio link",
      passed: Boolean(user.blog && user.blog.trim().length > 0),
      detail: user.blog || "Add a portfolio or LinkedIn URL in GitHub Profile settings",
    },
  ];

  const starterProfileReadme = `# Hi there, I'm ${user.name || user.login} 👋

I'm a Computer Science student & developer building practical web tools, clean APIs, and student-focused software.

## Currently Working On
- Building developer tooling and full-stack TypeScript apps
- Improving test coverage, CI/CD workflows, and documentation quality across my repos

## Tech Stack
- **Languages:** TypeScript, JavaScript, Python, Java, C++
- **Frontend:** Next.js, React, Tailwind CSS
- **Backend & Tools:** Node.js, Git, Docker, GitHub Actions

## Featured Projects
${
  pinnedCandidates.length > 0
    ? pinnedCandidates
        .slice(0, 3)
        .map(
          (r) =>
            `- **[${r.name}](${r.htmlUrl})** — ${r.description || `Built with ${r.language || "modern tooling"}`}`
        )
        .join("\n")
    : `- **[Project Name](https://github.com/${user.login}/project)** — Brief 1-line summary of impact and stack`
}

## Connect
- GitHub: [@${user.login}](${user.html_url})
`;

  return {
    username: user.login,
    name: user.name,
    avatarUrl: user.avatar_url,
    bio: user.bio,
    location: user.location,
    blog: user.blog,
    htmlUrl: user.html_url,
    publicRepos: user.public_repos,
    followers: user.followers,
    following: user.following,
    hasProfileReadmeRepo,
    profileReadmeLength,
    checklist,
    pinnedCandidates,
    languageDistribution,
    nextBuildSuggestions: nextBuildSuggestions.slice(0, 3),
    starterProfileReadme,
  };
}
