<?php

require __DIR__.'/bootstrap.php';

use Illuminate\Contracts\Console\Kernel;
use Illuminate\Database\QueryException;
use Tests\MySql\Application;
use Tests\MySql\Isolation;

try {
    $command = $argv[1] ?? '';
    if ($command === 'prepare') {
        $settings = Isolation::settings();
        $pdo = Isolation::connect(true);
        $pdo->exec('CREATE DATABASE `'.$settings['schema'].'` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
        $pdo->exec("CREATE USER 'phase2'@'127.0.0.1' IDENTIFIED BY ".$pdo->quote($settings['token']));
        $pdo->exec('GRANT ALL PRIVILEGES ON `'.$settings['schema']."`.* TO 'phase2'@'127.0.0.1'");
        $app = Application::boot();
        $kernel = $app->make(Kernel::class);
        $status = $kernel->call('migrate', ['--force' => true, '--no-interaction' => true]);
        echo $kernel->output();
        exit($status);
    }

    if ($command === 'shutdown') {
        Isolation::connect(true)->exec('SHUTDOWN');
        exit(0);
    }

    throw new RuntimeException('Unknown disposable MySQL command.');
} catch (Throwable $exception) {
    fwrite(STDERR, 'Disposable MySQL command failed: '.$exception::class.PHP_EOL);
    if ($exception instanceof QueryException) {
        fwrite(STDERR, 'SQLSTATE: '.($exception->errorInfo[0] ?? 'unknown').'; driver code: '.($exception->errorInfo[1] ?? 'unknown').PHP_EOL);
        foreach ($exception->getTrace() as $frame) {
            if (isset($frame['file'], $frame['line']) && str_contains(str_replace('\\', '/', $frame['file']), '/database/migrations/')) {
                fwrite(STDERR, basename($frame['file']).':'.$frame['line'].PHP_EOL);
                break;
            }
        }
    }
    exit(1);
}
