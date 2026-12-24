<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Schedule::command('documents:cleanup-expired-uploads --execute')
    ->hourly()
    ->withoutOverlapping();

Schedule::command('retention:process')->daily()->withoutOverlapping();
Schedule::command('retention:process --execute')->daily()->withoutOverlapping();
