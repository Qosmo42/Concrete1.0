<?php

namespace App\Filament\Admin\Resources;

use Filament\Resources\Pages\ViewRecord;

abstract class AdminViewRecord extends ViewRecord
{
    protected function authorizeAccess(): void
    {
        abort_unless(static::getResource()::canViewAny(), 403);
    }
}
