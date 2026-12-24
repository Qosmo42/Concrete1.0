<?php

namespace App\Filament\Admin\Resources;

use Filament\Resources\Pages\ListRecords;

abstract class AdminListRecords extends ListRecords
{
    protected function authorizeAccess(): void
    {
        abort_unless(static::getResource()::canViewAny(), 403);
    }
}
