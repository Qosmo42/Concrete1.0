#!/usr/bin/env python3
"""Exercise the app supervisor with disposable child processes."""
import os
import pathlib
import signal
import subprocess
import tempfile
import time

supervisor = pathlib.Path(__file__).resolve().parents[2] / 'infra/docker/serve.php'
with tempfile.TemporaryDirectory(prefix='collectiva-process-test-') as directory:
    root = pathlib.Path(directory)
    for name in ('nginx', 'php-fpm'):
        script = root / name
        script.write_text('#!/usr/bin/env python3\nimport os,signal,sys,time\n'
                          'open(os.environ["PROCESS_TEST_DIR"]+"/"+os.path.basename(sys.argv[0])+".pid","w").write(str(os.getpid()))\n'
                          'signal.signal(signal.SIGQUIT,lambda *_:sys.exit(0))\n'
                          'while True: time.sleep(.1)\n')
        script.chmod(0o755)
    env = {**os.environ, 'PATH': str(root) + os.pathsep + os.environ['PATH'], 'PROCESS_TEST_DIR': str(root)}
    server = subprocess.Popen(['php', str(supervisor)], env=env)
    try:
        for _ in range(100):
            if all((root / (name + '.pid')).exists() for name in ('nginx', 'php-fpm')):
                break
            time.sleep(.05)
        else:
            raise RuntimeError('Supervisor did not start both processes')
        server.send_signal(signal.SIGTERM)
        if server.wait(timeout=10) != 0:
            raise RuntimeError('Supervisor did not shut down cleanly')
        for name in ('nginx', 'php-fpm'):
            pid = int((root / (name + '.pid')).read_text())
            try:
                os.kill(pid, 0)
            except ProcessLookupError:
                continue
            raise RuntimeError(f'{name} remained running after shutdown')
        (root / 'nginx').write_text('#!/usr/bin/env python3\nimport sys\nsys.exit(23)\n')
        failed = subprocess.run(['php', str(supervisor)], env=env, timeout=10)
        if failed.returncode != 1:
            raise RuntimeError('Supervisor did not report child failure')
        print('Supervisor shutdown and child-failure checks passed')
    finally:
        if server.poll() is None:
            server.kill()
            server.wait()
