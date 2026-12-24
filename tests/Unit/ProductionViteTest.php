<?php

use App\Support\ProductionVite;

it('uses compiled assets when a stale hot marker exists in production', function () {
    $marker = tempnam(sys_get_temp_dir(), 'collectiva-hot-');
    try {
        file_put_contents($marker, 'http://localhost:5173');
        expect((new ProductionVite)->useHotFile($marker)->isRunningHot())->toBeFalse();
    } finally {
        unlink($marker);
    }
});
