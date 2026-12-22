"""Core Git forensics engine: attribution, N-day code survival, and AI thrash hotspots."""

from __future__ import annotations

import os
import subprocess
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from .detectors import AttributionResult, classify_commit, detect_heuristic_signal

_COMMIT_SEP = "===GIT_AI_LENS_COMMIT==="
_FIELD_SEP = "\x1f"


@dataclass
class FileChange:
    path: str
    added: int
    deleted: int


@dataclass
class CommitRecord:
    sha: str
    short_sha: str
    timestamp: int
    author_name: str
    author_email: str
    subject: str
    attribution: AttributionResult
    heuristic_flagged: bool
    lines_added: int
    lines_deleted: int
    files: List[FileChange] = field(default_factory=list)


@dataclass
class AgentStats:
    agent: str
    commits: int = 0
    lines_added: int = 0
    lines_deleted: int = 0
    survived_lines: int = 0
    evaluated_added_lines: int = 0

    @property
    def survival_rate(self) -> Optional[float]:
        if self.evaluated_added_lines == 0:
            return None
        return round((self.survived_lines / self.evaluated_added_lines) * 100.0, 1)


@dataclass
class ThrashHotspot:
    path: str
    ai_commits: int
    human_commits: int
    rapid_ai_clusters: int
    ai_lines_added: int
    ai_lines_reworked: int
    rework_ratio: float


@dataclass
class WeeklyBucket:
    week_label: str
    ai_lines: int = 0
    human_lines: int = 0
    ai_commits: int = 0
    human_commits: int = 0


@dataclass
class AnalysisReport:
    repo_name: str
    repo_path: str
    analyzed_at: str
    since: Optional[str]
    survival_days: int
    include_heuristics: bool
    total_commits: int
    ai_commits: int
    human_commits: int
    unattributed_burst_commits: int
    total_lines_added: int
    ai_lines_added: int
    human_lines_added: int
    ai_commit_share: float
    ai_line_share: float
    ai_survival_rate: Optional[float]
    human_survival_rate: Optional[float]
    ai_evaluated_lines: int
    human_evaluated_lines: int
    agents: List[AgentStats]
    hotspots: List[ThrashHotspot]
    weekly: List[WeeklyBucket]
    commits: List[CommitRecord]

    def to_dict(self) -> Dict[str, object]:
        return {
            "repo_name": self.repo_name,
            "repo_path": self.repo_path,
            "analyzed_at": self.analyzed_at,
            "since": self.since,
            "survival_days": self.survival_days,
            "include_heuristics": self.include_heuristics,
            "summary": {
                "total_commits": self.total_commits,
                "ai_commits": self.ai_commits,
                "human_commits": self.human_commits,
                "unattributed_burst_commits": self.unattributed_burst_commits,
                "total_lines_added": self.total_lines_added,
                "ai_lines_added": self.ai_lines_added,
                "human_lines_added": self.human_lines_added,
                "ai_commit_share_pct": self.ai_commit_share,
                "ai_line_share_pct": self.ai_line_share,
                "ai_survival_rate_pct": self.ai_survival_rate,
                "human_survival_rate_pct": self.human_survival_rate,
                "ai_evaluated_lines": self.ai_evaluated_lines,
                "human_evaluated_lines": self.human_evaluated_lines,
            },
            "agents": [
                {
                    "agent": a.agent,
                    "commits": a.commits,
                    "lines_added": a.lines_added,
                    "lines_deleted": a.lines_deleted,
                    "survival_rate_pct": a.survival_rate,
                }
                for a in self.agents
            ],
            "thrash_hotspots": [
                {
                    "path": h.path,
                    "ai_commits": h.ai_commits,
                    "human_commits": h.human_commits,
                    "rapid_ai_clusters": h.rapid_ai_clusters,
                    "ai_lines_added": h.ai_lines_added,
                    "ai_lines_reworked": h.ai_lines_reworked,
                    "rework_ratio_pct": h.rework_ratio,
                }
                for h in self.hotspots
            ],
            "weekly": [
                {
                    "week": w.week_label,
                    "ai_lines": w.ai_lines,
                    "human_lines": w.human_lines,
                    "ai_commits": w.ai_commits,
                    "human_commits": w.human_commits,
                }
                for w in self.weekly
            ],
        }


def _run_git(repo_path: Path, args: List[str]) -> str:
    proc = subprocess.run(
        ["git", "-C", str(repo_path), *args],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if proc.returncode != 0:
        raise RuntimeError(f"git {' '.join(args)} failed: {proc.stderr.strip()}")
    return proc.stdout


def _resolve_repo_name(repo_path: Path) -> str:
    try:
        url = _run_git(repo_path, ["config", "--get", "remote.origin.url"]).strip()
        if url:
            cleaned = url.rstrip("/")
            if cleaned.endswith(".git"):
                cleaned = cleaned[:-4]
            if ":" in cleaned and not cleaned.startswith(("http://", "https://", "ssh://")):
                return cleaned.split(":", 1)[1]
            parts = cleaned.split("/")
            if len(parts) >= 2:
                return f"{parts[-2]}/{parts[-1]}"
    except RuntimeError:
        pass
    return repo_path.resolve().name


def _parse_git_log(
    repo_path: Path,
    since: Optional[str],
    max_commits: Optional[int],
    include_heuristics: bool,
) -> Tuple[List[CommitRecord], int]:
    fmt = (
        f"{_COMMIT_SEP}%n"
        f"%H{_FIELD_SEP}%h{_FIELD_SEP}%ct{_FIELD_SEP}%an{_FIELD_SEP}%ae{_FIELD_SEP}"
        f"%cn{_FIELD_SEP}%ce{_FIELD_SEP}%B{_FIELD_SEP}"
    )
    cmd = ["log", "--no-merges", "--reverse", f"--format={fmt}", "--numstat"]
    if since:
        cmd.append(f"--since={since}")
    if max_commits:
        cmd.append(f"-n{max_commits}")

    raw = _run_git(repo_path, cmd)
    chunks = raw.split(_COMMIT_SEP)

    records: List[CommitRecord] = []
    last_ts_by_author: Dict[str, int] = {}
    unattributed_burst_count = 0

    for chunk in chunks:
        chunk = chunk.strip()
        if not chunk:
            continue
        parts = chunk.split(_FIELD_SEP)
        if len(parts) < 9:
            continue
        sha = parts[0].strip()
        short_sha = parts[1].strip()
        try:
            timestamp = int(parts[2].strip())
        except ValueError:
            continue
        author_name = parts[3].strip()
        author_email = parts[4].strip()
        committer_name = parts[5].strip()
        committer_email = parts[6].strip()
        message = parts[7].strip()
        numstat_block = parts[8].strip()

        files: List[FileChange] = []
        total_added = 0
        total_deleted = 0
        for line in numstat_block.splitlines():
            line = line.strip()
            if not line or "\t" not in line:
                continue
            cols = line.split("\t")
            if len(cols) < 3:
                continue
            add_s, del_s, path = cols[0], cols[1], cols[2]
            if add_s == "-" or del_s == "-":
                continue
            try:
                added = int(add_s)
                deleted = int(del_s)
            except ValueError:
                continue
            files.append(FileChange(path=path, added=added, deleted=deleted))
            total_added += added
            total_deleted += deleted

        author_key = author_email.lower() or author_name.lower()
        prev_ts = last_ts_by_author.get(author_key)
        delta_s = (timestamp - prev_ts) if prev_ts is not None else None
        last_ts_by_author[author_key] = timestamp

        subject = message.splitlines()[0] if message else "(no subject)"
        attribution = classify_commit(
            author_name=author_name,
            author_email=author_email,
            committer_name=committer_name,
            committer_email=committer_email,
            message=message,
            lines_added=total_added,
            files_changed=len(files),
            seconds_since_prev_same_author=delta_s,
            include_heuristics=include_heuristics,
        )

        heuristic_hit = False
        if not attribution.is_ai:
            h = detect_heuristic_signal(total_added, len(files), delta_s, subject)
            if h is not None:
                heuristic_hit = True
                unattributed_burst_count += 1
        elif attribution.confidence == "heuristic":
            heuristic_hit = True
            unattributed_burst_count += 1

        records.append(
            CommitRecord(
                sha=sha,
                short_sha=short_sha,
                timestamp=timestamp,
                author_name=author_name,
                author_email=author_email,
                subject=subject,
                attribution=attribution,
                heuristic_flagged=heuristic_hit,
                lines_added=total_added,
                lines_deleted=total_deleted,
                files=files,
            )
        )

    return records, unattributed_burst_count


def _compute_survival_and_hotspots(
    records: List[CommitRecord],
    survival_days: int,
) -> Tuple[Dict[str, Tuple[int, int]], List[ThrashHotspot]]:
    window_sec = survival_days * 86400
    thrash_window_sec = 48 * 3600

    cohorts_by_file: Dict[str, List[List[object]]] = defaultdict(list)

    file_ai_commits: Dict[str, int] = defaultdict(int)
    file_human_commits: Dict[str, int] = defaultdict(int)
    file_last_ai_ts: Dict[str, int] = {}
    file_rapid_ai_clusters: Dict[str, int] = defaultdict(int)
    file_ai_added: Dict[str, int] = defaultdict(int)
    file_ai_reworked: Dict[str, int] = defaultdict(int)

    for rec in records:
        for fc in rec.files:
            if fc.deleted > 0:
                to_delete = fc.deleted
                cohorts = cohorts_by_file[fc.path]
                for cohort in reversed(cohorts):
                    if to_delete <= 0:
                        break
                    c_ts = int(cohort[0])
                    c_is_ai = bool(cohort[2])
                    c_rem = int(cohort[4])
                    if c_rem <= 0:
                        continue
                    if (rec.timestamp - c_ts) <= window_sec:
                        deduct = min(c_rem, to_delete)
                        cohort[4] = c_rem - deduct
                        to_delete -= deduct
                        if c_is_ai:
                            file_ai_reworked[fc.path] += deduct

            if fc.added > 0:
                cohorts_by_file[fc.path].append(
                    [rec.timestamp, rec.attribution.agent, rec.attribution.is_ai, fc.added, fc.added]
                )

            if rec.attribution.is_ai:
                file_ai_commits[fc.path] += 1
                file_ai_added[fc.path] += fc.added
                prev_ai_ts = file_last_ai_ts.get(fc.path)
                if prev_ai_ts is not None and (rec.timestamp - prev_ai_ts) <= thrash_window_sec:
                    file_rapid_ai_clusters[fc.path] += 1
                file_last_ai_ts[fc.path] = rec.timestamp
            else:
                file_human_commits[fc.path] += 1

    survival_by_agent: Dict[str, List[int]] = defaultdict(lambda: [0, 0])
    for cohorts in cohorts_by_file.values():
        for cohort in cohorts:
            agent = str(cohort[1])
            initial = int(cohort[3])
            remaining = int(cohort[4])
            survival_by_agent[agent][0] += remaining
            survival_by_agent[agent][1] += initial

    survival_map: Dict[str, Tuple[int, int]] = {
        agent: (vals[0], vals[1]) for agent, vals in survival_by_agent.items()
    }

    hotspots: List[ThrashHotspot] = []
    for path, ai_c in file_ai_commits.items():
        if ai_c < 2:
            continue
        added = file_ai_added[path]
        reworked = file_ai_reworked[path]
        clusters = file_rapid_ai_clusters[path]
        if reworked == 0:
            continue
        ratio = round((reworked / added) * 100.0, 1) if added > 0 else 0.0
        hotspots.append(
            ThrashHotspot(
                path=path,
                ai_commits=ai_c,
                human_commits=file_human_commits[path],
                rapid_ai_clusters=clusters,
                ai_lines_added=added,
                ai_lines_reworked=reworked,
                rework_ratio=ratio,
            )
        )

    hotspots.sort(key=lambda h: (h.rework_ratio, h.rapid_ai_clusters, h.ai_commits), reverse=True)
    return survival_map, hotspots[:10]


def analyze_repo(
    repo_path: str | os.PathLike[str] = ".",
    since: Optional[str] = None,
    max_commits: Optional[int] = None,
    survival_days: int = 14,
    include_heuristics: bool = False,
) -> AnalysisReport:
    path = Path(repo_path).resolve()
    if not (path / ".git").exists():
        top = _run_git(path, ["rev-parse", "--show-toplevel"]).strip()
        path = Path(top)

    repo_name = _resolve_repo_name(path)
    records, unattributed_bursts = _parse_git_log(
        repo_path=path,
        since=since,
        max_commits=max_commits,
        include_heuristics=include_heuristics,
    )

    survival_map, hotspots = _compute_survival_and_hotspots(records, survival_days=survival_days)

    agent_map: Dict[str, AgentStats] = {}
    weekly_map: Dict[str, WeeklyBucket] = {}

    ai_commits = 0
    human_commits = 0
    ai_lines = 0
    human_lines = 0

    for rec in records:
        agent_name = rec.attribution.agent
        if agent_name not in agent_map:
            agent_map[agent_name] = AgentStats(agent=agent_name)
        st = agent_map[agent_name]
        st.commits += 1
        st.lines_added += rec.lines_added
        st.lines_deleted += rec.lines_deleted

        dt = datetime.fromtimestamp(rec.timestamp, tz=timezone.utc)
        iso_year, iso_week, _ = dt.isocalendar()
        w_key = f"{iso_year}-W{iso_week:02d}"
        if w_key not in weekly_map:
            weekly_map[w_key] = WeeklyBucket(week_label=w_key)
        wb = weekly_map[w_key]

        if rec.attribution.is_ai:
            ai_commits += 1
            ai_lines += rec.lines_added
            wb.ai_lines += rec.lines_added
            wb.ai_commits += 1
        else:
            human_commits += 1
            human_lines += rec.lines_added
            wb.human_lines += rec.lines_added
            wb.human_commits += 1

    ai_survived = 0
    ai_evaluated = 0
    human_survived = 0
    human_evaluated = 0

    for agent_name, st in agent_map.items():
        surv, eval_n = survival_map.get(agent_name, (0, 0))
        st.survived_lines = surv
        st.evaluated_added_lines = eval_n
        if agent_name == "Human":
            human_survived += surv
            human_evaluated += eval_n
        else:
            ai_survived += surv
            ai_evaluated += eval_n

    total_commits = ai_commits + human_commits
    total_lines = ai_lines + human_lines
    ai_commit_share = round((ai_commits / total_commits) * 100.0, 1) if total_commits else 0.0
    ai_line_share = round((ai_lines / total_lines) * 100.0, 1) if total_lines else 0.0
    ai_survival_rate = round((ai_survived / ai_evaluated) * 100.0, 1) if ai_evaluated else None
    human_survival_rate = round((human_survived / human_evaluated) * 100.0, 1) if human_evaluated else None

    agents_sorted = sorted(
        agent_map.values(),
        key=lambda a: (a.agent != "Human", a.lines_added, a.commits),
        reverse=True,
    )
    weekly_sorted = [weekly_map[k] for k in sorted(weekly_map.keys())][-8:]

    return AnalysisReport(
        repo_name=repo_name,
        repo_path=str(path),
        analyzed_at=datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        since=since,
        survival_days=survival_days,
        include_heuristics=include_heuristics,
        total_commits=total_commits,
        ai_commits=ai_commits,
        human_commits=human_commits,
        unattributed_burst_commits=unattributed_bursts,
        total_lines_added=total_lines,
        ai_lines_added=ai_lines,
        human_lines_added=human_lines,
        ai_commit_share=ai_commit_share,
        ai_line_share=ai_line_share,
        ai_survival_rate=ai_survival_rate,
        human_survival_rate=human_survival_rate,
        ai_evaluated_lines=ai_evaluated,
        human_evaluated_lines=human_evaluated,
        agents=agents_sorted,
        hotspots=hotspots,
        weekly=weekly_sorted,
        commits=list(reversed(records)),
    )
