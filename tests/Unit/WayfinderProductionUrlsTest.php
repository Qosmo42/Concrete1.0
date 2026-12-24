<?php

use Illuminate\Filesystem\Filesystem;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Process\Process;

class WayfinderProductionUrlsTest extends TestCase
{
    public function test_production_generation_keeps_internal_routes_relative(): void
    {
        $path = sys_get_temp_dir().'/collectiva-wayfinder-test-'.bin2hex(random_bytes(8));
        try {
            foreach (['http://localhost', 'https://collectiva.plai.ac.id'] as $origin) {
                $process = new Process([
                    PHP_BINARY, 'artisan', 'wayfinder:generate', '--with-form', '--skip-database', '--path='.$path,
                ], dirname(__DIR__, 2), ['APP_ENV' => 'production', 'APP_URL' => $origin]);
                $process->mustRun();
                $routes = file_get_contents($path.'/routes/index.ts');
                self::assertStringContainsString("url: '/login'", $routes);
                self::assertStringContainsString("url: '/logout'", $routes);

                $files = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($path, FilesystemIterator::SKIP_DOTS));
                foreach ($files as $file) {
                    self::assertStringNotContainsString($origin, file_get_contents($file->getPathname()));
                }
            }
        } finally {
            (new Filesystem)->deleteDirectory($path);
        }
    }
}
