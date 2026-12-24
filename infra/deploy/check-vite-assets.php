<?php

// Read-only release check; does not bootstrap Laravel or load the environment.
$root = $argv[1] ?? dirname(__DIR__, 2);
if (! is_dir($root) || is_link($root)) {
    throw new RuntimeException('Release root must be a real directory.');
}
$public = realpath($root).'/public';
$build = $public.'/build';
if (file_exists($public.'/hot') || is_link($public.'/hot')) {
    throw new RuntimeException('Exclude public/hot from the production release.');
}

$manifest = json_decode(file_get_contents($build.'/manifest.json'), true, flags: JSON_THROW_ON_ERROR);
foreach (['resources/css/app.css', 'resources/js/app.ts', 'resources/js/filament/document-upload.ts', 'resources/js/pages/public/Home.vue', 'resources/js/pages/admin/partners/Index.vue'] as $entry) {
    if (! isset($manifest[$entry]['file'])) {
        throw new RuntimeException('Missing Vite entry: '.$entry);
    }
}
foreach ($manifest as $chunk) {
    foreach ([$chunk['file'], ...($chunk['css'] ?? []), ...($chunk['assets'] ?? [])] as $file) {
        if (! str_starts_with($file, 'assets/') || str_contains($file, '..') || ! is_file($build.'/'.$file)) {
            throw new RuntimeException('Invalid or missing compiled asset.');
        }
        if (preg_match('/\.(js|css)$/', $file) && preg_match('~@vite/client|https?://(?:localhost|127\.0\.0\.1):5173~i', file_get_contents($build.'/'.$file))) {
            throw new RuntimeException('Development asset reference found in '.$file);
        }
    }
    foreach ([...($chunk['imports'] ?? []), ...($chunk['dynamicImports'] ?? [])] as $import) {
        if (! isset($manifest[$import])) {
            throw new RuntimeException('Missing Vite import: '.$import);
        }
    }
}
foreach (['css/filament/filament/app.css', 'js/filament/filament/app.js', 'js/filament/actions/actions.js', 'js/filament/schemas/schemas.js', 'js/filament/tables/tables.js'] as $asset) {
    if (! is_file($public.'/'.$asset)) {
        throw new RuntimeException('Missing Filament asset: '.$asset);
    }
}
$fonts = json_decode(file_get_contents($build.'/fonts-manifest.json'), true, flags: JSON_THROW_ON_ERROR);
if (! is_file($build.'/'.$fonts['style']['file'])) {
    throw new RuntimeException('Missing compiled font stylesheet.');
}
printf("Verified %d Vite entries and the local font stylesheet.\n", count($manifest));
