<?php

require dirname(__DIR__).'/vendor/autoload.php';

// Collision registers its own failure printer even with PHPUnit --no-output.
foreach (['COLLISION_PRINTER', 'COLLISION_PRINTER_COMPACT', 'COLLISION_PRINTER_PROFILE'] as $name) {
    unset($_SERVER[$name], $_ENV[$name]);
    putenv($name);
}
$_SERVER['PAO_DISABLE'] = $_ENV['PAO_DISABLE'] = 'true';
putenv('PAO_DISABLE=true');
