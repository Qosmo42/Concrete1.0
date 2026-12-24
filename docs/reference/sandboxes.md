# Sandboxes

Deciplain runs two kinds of untrusted programs: **code a model wrote**, which runs while the project's tests check
it, and **coding agents** (Codex, Claude Code, Antigravity), which edit a private copy of your project. Both run only
inside an operating-system sandbox that Deciplain has just checked. If the check fails, nothing runs: there is no
weaker fallback and no "run anyway" switch.

## What each system uses

| | Linux | Windows | macOS |
|---|---|---|---|
| Model-written code | bubblewrap | AppContainer inside a Job Object | Seatbelt (`sandbox-exec`) |
| Coding agents | bubblewrap | **Refused**: Codex and Claude Code cannot run in an AppContainer | Seatbelt with internet only (**experimental**) |
| Checked before every run | Yes | Yes | Yes |

The Windows and macOS sandboxes are new in 0.1.0-rc.3 and **experimental**; earlier versions refuse model-written code
and coding agents on both systems. So far they have passed only on GitHub's hosted machines, not on a real desktop (*CI* evidence, see [Platform support](platform-support.md)). On macOS the real Codex and Claude Code
commands start in the coding-agent sandbox there; no signed-in agent run has been tested on a real Mac yet. On
Windows coding agents stay refused (see [below](#why-windows-refuses-coding-agents)).

## Model-written code

Every verification copies the project into a disposable folder and runs the project's own tests there. Inside the
sandbox the code:

- has **no network**, neither the internet nor services on your computer;
- **cannot read your files**, only the project copy, which is read-only;
- can write only to a private temporary folder that is deleted afterwards;
- cannot inspect, signal or control your other programs, including Deciplain;
- gets an empty environment: no keys, tokens or settings of yours;
- runs with time, memory and process limits, and everything it started ends with the run.

A second, in-process guard stops generated code at the moment it tries to start a program, use the network or load
native code, unless the project's verification contract allows it. The operating-system sandbox stays in place even
when the contract allows these things.

### Linux: bubblewrap

New user, network, process and mount namespaces; only `/usr` (read-only), the project copy and an empty `/tmp`;
all capabilities dropped; `prlimit` resource limits.

### Windows: AppContainer and Job Object

- **A new AppContainer for every run**, with no capabilities. Windows refuses network connections to it, including
  to services on the same computer, and it can open only objects that name its own identity (or all apps, as
  Windows' system folders do). Each run's folders get an access entry for that run's identity alone; the profile is
  deleted after the run, and the uninstaller removes any profile an interrupted run left behind.
- **The Python runtime** is opened to Deciplain's sandboxes through one capability that only they hold, the
  approach Chromium uses for its own sandbox. This adds one read-only access entry to Deciplain's runtime folder.
- **Private folders work inside.** Python on Windows gives a folder created with `mode=0o700` (as
  `tempfile.mkdtemp` does) an access list that names only your user, which an AppContainer cannot use. Inside the
  sandbox such a folder takes the access list of the run's own private folder instead.
- **A Job Object** ends every process of the run when the run ends or Deciplain stops, limits the number of
  processes, memory per process and CPU time, and blocks the clipboard, desktop switching, global atoms and system
  settings.

Before each verification a probe runs in exactly this sandbox and must show that it is in an AppContainer at low
integrity inside the job, cannot connect to a local or internet address, cannot read or list a test file in your
user folders, cannot write to the project copy, the runtime or your folders, cannot open Deciplain's process, and
sees only the environment variables Deciplain set.

### macOS: Seatbelt

`sandbox-exec` with a deny-by-default profile that allows reading the system's libraries, the Python runtime, the
project copy and the guard; writing only the run's temporary folder; starting only the runtime and the programs in
`/usr/bin` and `/bin`; no network of any kind; signals and process information only inside the same sandbox. Each
run gets its own process group, which is ended on time-out and after the run. Limits enforced by the kernel: CPU
time, file size, open files, no core dumps, and the number of processes.

The same kind of probe runs before every verification.

**Differences from Linux, stated plainly:**

- **Memory is limited by Deciplain, not by the kernel.** macOS refuses memory limits for ordinary programs. Deciplain
  reads the memory of every process of the run four times a second and ends the whole run when one uses more than
  2 GiB (the limit Windows uses). Between two readings a process can briefly use more.
- **The process limit counts all your processes.** macOS limits processes per user, not per run, so a run may start
  64 more processes than you had when it began. If other programs of yours end while it runs, it may start that many
  more (68 were seen once on GitHub's Intel Macs).
- **Every process of a run ends with it**, also one that started a new session to leave the run's process group:
  Deciplain finds it by its sandbox, whose rules are the only ones that name the run's private folder.
- There is no private loopback network. On Linux the sandbox has its own, and on Windows an AppContainer may talk to
  itself; on macOS, allowing `localhost` would also reach the services running on your computer. So a project whose
  own tests start a local server (for example an HTTP server on `127.0.0.1`) fails verification on macOS, with the
  test named, instead of being given that access.

`sandbox-exec` is marked deprecated by Apple but is enforced by the same kernel sandbox Apple's own apps use; if a
future macOS removes it, the probe fails and model-written code stops running there.

## Coding agents

Coding agents differ from model-written code in two ways: they need the internet (to reach their own service) and
their own sign-in files. On Linux, bubblewrap gives an agent the network, its program folder (read-only), a private
copy of the project, an output folder and an isolated home that contains only its sign-in files; your home folder,
keys and other projects are hidden.

On macOS the agent is started by a small trusted launcher that is part of Deciplain. The launcher builds the
sandbox, runs the agent in it, and passes the agent's output back unchanged. When the agent ends, when you cancel it,
or when Deciplain itself stops, every process of the run ends.

- **Windows:** coding agents are refused; see [below](#why-windows-refuses-coding-agents).
- **macOS:** the Seatbelt profile for model-written code, plus outgoing connections, name lookups and certificate
  checks. Connections to your own computer stay refused, including through its network address. Seatbelt cannot tell
  other machines on your local network from the internet, so it does not refuse those. The agent's program folder is
  readable but not writable.

On macOS the agent cannot read your files, your login Keychain, or Deciplain's own processes and settings. It gets
no environment variables of yours, and its home is a private folder of the run.

Before the first agent run, a probe goes through the same launcher. It must show that the probe cannot connect to
your computer, cannot read or list your files, cannot change the agent's program folder, cannot stop Deciplain, and
inherits nothing from your environment. Otherwise no agent runs. Deciplain never runs an agent outside a sandbox: the
unsandboxed mode used by Linux test harnesses is refused on every other system.

What was checked, on GitHub's hosted Windows and macOS machines:

| | Windows (AppContainer, internetClient) | macOS (Seatbelt, agent profile) |
|---|---|---|
| Internet: name lookup, connection, TLS | Works | Works |
| Your computer (loopback, IPv4 and IPv6) | Refused | Refused |
| Your computer's own network address | Refused | Refused |
| Your user folder | Refused | Refused |
| A test password stored in Credential Manager or the login Keychain | Refused | Refused |
| The real `codex` and `claude` commands start | **No** (see below) | Yes |

### Signing in to Claude Code on macOS

Claude Code normally keeps its sign-in in the login Keychain. The agent sandbox cannot reach the Keychain, so a
sign-in kept there would never be seen by Claude Code's runs. On macOS, Deciplain therefore runs Claude Code's own
sign-in command (`claude auth login`) inside the same sandbox, in a Terminal window. With no Keychain in reach,
Claude Code keeps the sign-in in the account's private profile folder, which only that account's runs can read. That
is also where it keeps it on Linux, and where Codex keeps its own on every system. The sandbox also refuses
connections to your own computer, so Claude Code cannot hear back from the browser by itself. Open the link shown in
the window, sign in, and paste the code you get back into the window.

The sandbox gives this sign-in one thing an agent run never gets: the private terminal that the sign-in window
created for it, so you can paste the code. Your other terminal windows stay out of reach.

Two consequences:

- **"This computer's sign-in" does not work for Claude Code on a Mac.** The sign-in you made in Claude Code itself
  is in your Keychain. Deciplain does not read your Keychain, so connect a separate Claude Code account in Deciplain.
- **Typing the sign-in command yourself does not help on a Mac**, because outside the sandbox it would save to the
  Keychain again. Deciplain does not show that command there.

On GitHub's hosted macOS machines, a stand-in command signed in this way: it took a pasted code in its private
terminal and saved to the profile folder only. The real `claude auth login` was also started this way and showed
its sign-in link, but nothing was signed in to. The step where Claude Code saves a real sign-in to the profile file
has not been tested yet: it needs a real account, on a real Mac.

### Why Windows refuses coding agents

The Windows sandbox for coding agents (a new AppContainer with outgoing internet only, inside a Job Object) passes
every isolation check. The agents still cannot work in it. Measured on GitHub's Windows Server 2025 machines, each
inside that sandbox:

| In an AppContainer | Result |
|---|---|
| Open `NUL`, the empty device that programs send unwanted output to | Refused (access denied): Windows' own access list for `NUL` has no entry for app containers |
| Create the named pipes Node.js uses to talk to the programs it starts | Refused, except for names under `\\.\pipe\LOCAL\`, which Node.js does not use |
| Read the root of the system drive (`C:\`) | Refused |
| Codex (a Node.js program) | Stops at start-up: `EPERM: operation not permitted, lstat 'C:\'` |
| Claude Code's own program (`claude.exe`) | Starts, and reads its sign-in from its profile folder |
| Git (`git.exe`) | Stops at once: `could not open '/dev/null' for reading and writing` (that is `NUL`) |
| Git Bash, which Claude Code uses to run commands on Windows | Cannot start: Windows denies its runtime the shared objects it creates |
| Windows PowerShell 5.1 | Starts but loads none of its commands |

So Codex cannot start, and Claude Code could neither use Git nor run commands the usual way. Each of the refusals
above could only be lifted by loosening security settings for the whole computer (the access list of `NUL`, or
reading rights on the system drive for every app container). Deciplain does not do that, and it never runs agents
outside a sandbox instead. Antigravity was not measured on Windows; it is refused with the others. On Windows the
three agents are shown as unavailable, with this reason, and Deciplain does not open a sign-in for them, since no
check or run could use it.

What would change this: the agents and the tools they use supporting a run inside an AppContainer, or a Windows
sandbox design that gives them these things without loosening them for the whole computer. Model-written code is not
affected: it needs none of these, and it runs in its own AppContainer on Windows.

### Still open

This is **experimental**. Signing in to a real agent account is something Deciplain's automated checks never do. So
no signed-in Codex or Claude Code run has been tested on a real Mac yet.
