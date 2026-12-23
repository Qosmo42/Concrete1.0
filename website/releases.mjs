import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
export function releases(
  cwd = root,
  releasedOnly = process.env.CODEATLAS_RELEASES_ONLY === "1",
) {
  const git = (...args) =>
    execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  const tags = git("tag", "--sort=-version:refname")
    .split("\n")
    .filter((t) => /^v\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(t));
  const items = tags.map((tag) => {
    const sha = git("rev-list", "-1", tag);
    const date = git("show", "-s", "--format=%cs", sha);
    const message = git(
      "for-each-ref",
      "--format=%(contents)",
      "refs/tags/" + tag,
    );
    const [title, ...lines] = (
      message || git("show", "-s", "--format=%s", sha)
    ).split("\n");
    const notes = lines.filter(Boolean).map((s) => s.replace(/^[-*] /, ""));
    if (!notes.length) {
      const older = tags[tags.indexOf(tag) + 1];
      notes.push(
        ...git(
          "log",
          "--no-merges",
          "--format=%s",
          older ? older + ".." + tag : tag,
        )
          .split("\n")
          .filter((t) => t && t !== title),
      );
    }
    return { tag, sha, date, title, notes };
  });
  if (releasedOnly) {
    if (!items.length)
      throw new Error("Fetch release tags before building Pages");
    return items;
  }
  const current =
    "v" + JSON.parse(readFileSync(join(cwd, "package.json"), "utf8")).version;
  if (!tags.includes(current)) {
    items.unshift({
      tag: current,
      sha: "",
      date: "",
      title: "Unreleased",
      notes: git(
        "log",
        "-5",
        "--format=%s",
        tags.length ? tags[0] + "..HEAD" : "HEAD",
      )
        .split("\n")
        .filter(Boolean),
    });
  }
  return items;
}
