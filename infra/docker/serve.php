<?php

declare(strict_types=1);

pcntl_async_signals(true);
$stopping = false;
pcntl_signal(SIGTERM, static function () use (&$stopping): void { $stopping = true; });
pcntl_signal(SIGINT, static function () use (&$stopping): void { $stopping = true; });
$processes = [];
$failed = false;
foreach ([['php-fpm', '-F'], ['nginx', '-g', 'daemon off;']] as $command) {
    $process = proc_open($command, [0 => STDIN, 1 => STDOUT, 2 => STDERR], $pipes);
    if (! is_resource($process)) {
        $failed = true;
        break;
    }
    $processes[] = $process;
}
while (! $stopping && ! $failed) {
    foreach ($processes as $process) {
        if (! proc_get_status($process)['running']) {
            $failed = true;
            break;
        }
    }
    usleep(200000);
}
foreach ($processes as $process) {
    $status = proc_get_status($process);
    if ($status['running']) {
        proc_terminate($process, SIGQUIT);
    }
}
$deadline = microtime(true) + ($failed ? 30 : 660);
foreach ($processes as $process) {
    while (proc_get_status($process)['running'] && microtime(true) < $deadline) {
        usleep(200000);
    }
    $status = proc_get_status($process);
    if ($status['running']) {
        proc_terminate($process, SIGKILL);
    }
    proc_close($process);
}
exit($failed ? 1 : 0);
