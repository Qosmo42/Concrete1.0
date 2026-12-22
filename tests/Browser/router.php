<?php

use Illuminate\Http\Request;
use Tests\Browser\Application;

$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$public = realpath(dirname(__DIR__, 2).'/public');
$file = realpath($public.rawurldecode($path));
if ($file && str_starts_with($file, $public.DIRECTORY_SEPARATOR) && is_file($file)
    && in_array(strtolower(pathinfo($file, PATHINFO_EXTENSION)), ['js', 'css', 'woff', 'woff2', 'svg', 'png', 'ico', 'json', 'webp'], true)) {
    return false;
}
if (preg_match('~^/testing-policy/(program_terms|progress_data|leaderboard_display)$~D', $path)) {
    header('Content-Type: text/html; charset=utf-8');
    echo '<!doctype html><html lang="id"><title>Kebijakan sintetis E2E</title><main><h1>Kebijakan sintetis untuk pengujian lokal</h1><p>Bukan kebijakan produksi.</p></main></html>';

    return;
}
require dirname(__DIR__, 2).'/vendor/autoload.php';
$app = Application::boot();
$app->handleRequest(Request::capture());
