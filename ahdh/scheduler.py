"""FIFO scheduling shared by terminal and desktop workers."""

from contextlib import closing, contextmanager
import ctypes as c
from ctypes import wintypes as w
import hashlib
import json
import sqlite3

from .lifecycle import TERMINAL, RunBusy, dependency_status, finish_run, ownership, queued_event, request_cancel, run_job
from .process_tree import api, close

create_mutex = api("CreateMutexW", w.HANDLE, c.c_void_p, w.BOOL, w.LPCWSTR)
wait = api("WaitForSingleObject", w.DWORD, w.HANDLE, w.DWORD)
release = api("ReleaseMutex", w.BOOL, w.HANDLE)
MUTEX = r"Local\AHDH.Execution"
PENDING = {"queued", "running", "cancel_requested"}
STATUS_EVENTS = sorted(TERMINAL | PENDING | {"dispatched", "applied"})


def tasks(journal):
    # The sequence of queued events is the durable FIFO order. Later events only update status.
    marks = ",".join("?" for _ in STATUS_EVENTS)
    with closing(sqlite3.connect(journal.database)) as db:
        rows = db.execute(
            f"""SELECT submitted.run, submitted.data,
                (SELECT event FROM events AS update_event
                 WHERE update_event.run = submitted.run AND event IN ({marks})
                 ORDER BY seq DESC LIMIT 1)
                FROM events AS submitted WHERE submitted.event = 'queued'
                ORDER BY submitted.seq""",
            STATUS_EVENTS,
        )
        jobs = []
        for run, data, status in rows:
            details = json.loads(data)
            task = details["task"]
            jobs.append({"id": run, "status": "running" if status == "dispatched" else status,
                         "repo": task["repo"], "objective": task["objective"], "revision": details["revision"],
                         "depends_on": task.get("depends_on", []),
                         "routing": details.get("routing"), "verification": details.get("verification"),
                         "recovered_from": details.get("recovered_from")})
        statuses = {job["id"]: job["status"] for job in jobs}
        for job in jobs:
            if job["depends_on"]:
                job["waiting_for"] = [run for run in job["depends_on"] if statuses.get(run) in PENDING]
        return jobs


@contextmanager
def execution_slot(name=MUTEX):
    handle = create_mutex(None, False, name)
    if not handle:
        raise c.WinError(c.get_last_error())
    try:
        result = wait(handle, 200)
        if result == 0x102:  # WAIT_TIMEOUT
            yield False
        elif result in (0, 0x80):  # WAIT_OBJECT_0 or WAIT_ABANDONED
            try:
                yield True
            finally:
                release(handle)
        else:
            raise c.WinError(c.get_last_error())
    finally:
        close(handle)


def repository_slot_name(repo):
    identity = hashlib.sha256(repo.casefold().encode("utf-8")).hexdigest()
    return rf"Local\AHDH.Repository.{identity}"


def process_queue(journal, until=None, notify=lambda run, event: None, stop=lambda: False):
    target = queued_event(journal.events(until)) if until else None
    verification_only = bool(target and target["task"].get("verification_only"))
    isolated_check = verification_only and target["task"].get("verification_isolation") == "appcontainer"
    slot_name = repository_slot_name(target["task"]["repo"]) if isolated_check else MUTEX
    finished = []
    interrupted = False

    def interrupt(run):
        nonlocal interrupted
        interrupted = True
        try:
            request_cancel(journal, until or run)
        except ValueError:
            pass

    while not stop() and not interrupted:
        pending = [job for job in tasks(journal) if job["status"] in PENDING]
        if not pending or (until and all(job["id"] != until for job in pending)):
            return finished
        try:
            with execution_slot(slot_name) as acquired:
                if not acquired:
                    continue
                if stop():
                    return finished
                jobs = tasks(journal)
                if until and not any(job["id"] == until and job["status"] in PENDING for job in jobs):
                    return finished
                for job in jobs:
                    state, run = job["status"], job["id"]
                    if verification_only and run != until:
                        continue
                    if state in ("running", "cancel_requested"):
                        # Isolated checks may execute independently. Never recover an owned run.
                        with ownership(journal, run) as acquired_run:
                            if acquired_run:
                                status = finish_run(journal, run, "interrupted", {})
                                finished.append({"id": run, "status": status})
                                if until == run:
                                    return finished
                        continue
                    if state == "queued":
                        waiting, failed = dependency_status(journal, job["depends_on"])
                        if waiting and not failed:
                            continue
                        with execution_slot(repository_slot_name(job["repo"])) as acquired_repo:
                            if not acquired_repo:
                                break
                            try:
                                status = run_job(journal, run, notify=lambda event: notify(run, event),
                                                 interrupt=lambda: interrupt(run))
                            except RunBusy:
                                # A concurrent cancellation may hold the lease for this queued row.
                                break
                        finished.append({"id": run, "status": status})
                        break
                else:
                    return finished
        except KeyboardInterrupt:
            if not until:
                return finished
            interrupt(until)
    return finished
