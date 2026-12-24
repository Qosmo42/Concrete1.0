"""Runs INSIDE the verification sandbox, as `sitecustomize`, before any project or generated code is imported.

Stops generated code at the moment it tries to start a program, use the network or load native code, however the
call was written. It is the second barrier: the first one is the operating-system sandbox (bubblewrap on Linux, an
AppContainer on Windows, Seatbelt on macOS), which has no network and nothing of the host to reach. Code in the same process can in principle defeat an in-process guard, so never rely on it alone.
"""


def _install():
    import atexit
    import json
    import os
    import sys

    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "policy.json"), encoding="utf-8") as fh:
        policy = json.load(fh)
    normcase, normpath, isabs, join, sep = os.path.normcase, os.path.normpath, os.path.isabs, os.path.join, os.sep
    realpath = os.path.realpath
    real_names = {}

    def canonical(name):  # one spelling for one file: links and Windows short names (RUNNER~1) are resolved
        found = real_names.get(name)
        if found is None:
            found = real_names[name] = normcase(realpath(normpath(name)))
        return found

    root = canonical(policy["root"]).rstrip(sep) + sep  # POSIX: "/work/repo/"; Windows and macOS: the real folder
    generated = frozenset(canonical(g) for g in policy["generated_files"])
    permitted = frozenset(policy["permitted_capabilities"])
    marker = policy["marker"]
    fd = os.dup(2)  # kept, so that output capturing or redirection by the tests cannot hide a report
    write, leave, getframe, getpid = os.write, os._exit, sys._getframe, os.getpid
    process_events = frozenset({
        "subprocess.Popen", "os.system", "os.exec", "os.posix_spawn", "os.spawn", "os.startfile", "os.forkpty", "pty.spawn",
        "_posixsubprocess.fork_exec", "_winapi.CreateProcess",
    })
    network_events = frozenset({
        "urllib.Request", "http.client.connect", "http.client.send", "ftplib.connect", "smtplib.connect", "poplib.connect",
        "imaplib.open", "nntplib.connect", "telnetlib.Telnet.open", "webbrowser.open",
    })
    state = {"generated_code_loaded": False}
    import socket as _socket_module

    # Where the system has no native socketpair (Windows), Python builds one from a listener and a connection on the
    # loopback address, inside this process; asyncio does so for every event loop. Those calls reach nothing outside
    # the process. They are recognised by the identity of the standard library's own code object, which code cannot
    # fake by giving another function the same name or file.
    socketpair_code = frozenset(
        f.__code__ for f in (getattr(_socket_module, n, None) for n in ("_fallback_socketpair", "socketpair"))
        if getattr(f, "__code__", None) is not None)
    socketpair_events = frozenset({"socket.bind", "socket.connect", "socket.listen"})

    def path_of(code):
        name = code.co_filename
        return canonical(name if isabs(name) else join(root, name))

    def capability(event, args):
        if event in process_events:
            return "process"
        if event in network_events:
            return "network"
        if event.startswith("socket."):
            if event in ("socket.gethostname", "socket.__new__"):  # an unconnected socket reaches nothing
                return None
            return "network"
        if event.startswith("ctypes.") and not (event == "ctypes.dlopen" and args[0] is None):  # `import ctypes` itself does that
            return "native_code"
        return None

    def check(event, args):
        if event == "exec":
            if not state["generated_code_loaded"] and hasattr(args[0], "co_filename") and path_of(args[0]) in generated:
                state["generated_code_loaded"] = True
            return
        cap = capability(event, args)
        if cap is None or cap in permitted:
            return
        if event in socketpair_events:
            frame = getframe(0).f_back
            while frame is not None:
                if frame.f_code in socketpair_code:
                    return
                frame = frame.f_back
        frame, by_generated, by_project = getframe(0).f_back, False, False  # no caller at all: e.g. an exit handler
        while frame is not None:
            path = path_of(frame.f_code)
            by_generated = by_generated or path in generated
            by_project = by_project or path.startswith(root)
            frame = frame.f_back
        # The project's own tests may do this. Generated code may not, and neither may a call without a project caller
        # (a thread, an exit handler or a finalizer) once generated code has been loaded.
        if not by_generated and (by_project or not state["generated_code_loaded"]):
            return
        write(fd, ("\n" + marker + " BLOCKED " + cap + " " + event + "\n").encode())
        leave(97)

    sys.addaudithook(check)

    try:
        import _posixsubprocess  # multiprocessing uses it directly and Python raises no audit event for it
    except ImportError:  # Windows: processes start through _winapi.CreateProcess, which raises an audit event
        _posixsubprocess = None
    if _posixsubprocess is not None:
        start_program = _posixsubprocess.fork_exec

        def fork_exec(*args):
            check("_posixsubprocess.fork_exec", args)
            return start_program(*args)

        _posixsubprocess.fork_exec = fork_exec

    if sys.platform == "win32":
        # asyncio's Windows event loop connects and sends through overlapped I/O, which raises no audit event.
        try:
            from asyncio import windows_events
        except ImportError:
            windows_events = None
        proactor = getattr(windows_events, "IocpProactor", None)
        for name, event in (("connect", "socket.connect"), ("sendto", "socket.sendto"), ("connect_pipe", "socket.connect")):
            original = getattr(proactor, name, None)
            if original is None:
                continue

            def reported(self, *args, _original=original, _event=event, **kwargs):
                check(_event, args)
                return _original(self, *args, **kwargs)

            setattr(proactor, name, reported)

    if os.environ.get("DECIPLAIN_SANDBOX_CHILD") != "1":
        os.environ["DECIPLAIN_SANDBOX_CHILD"] = "1"
        main_pid = getpid()

        def finished():  # missing if the process was ended early, e.g. to fake a passing result
            if getpid() == main_pid:
                write(fd, ("\n" + marker + " FINISHED\n").encode())

        atexit.register(finished)


_install()
del _install
