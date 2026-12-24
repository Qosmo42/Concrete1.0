<?php

namespace App\Filament\Admin\Resources;

use App\Models\User;
use Filament\Resources\Resource;
use Illuminate\Database\Eloquent\Model;

abstract class AdminReadOnlyResource extends Resource
{
    public static function canViewAny(): bool
    {
        $user = auth()->user();

        return $user instanceof User && $user->canAccessAdministration();
    }

    public static function canCreate(): bool
    {
        return false;
    }

    public static function canEdit(Model $record): bool
    {
        return false;
    }

    public static function canDelete(Model $record): bool
    {
        return false;
    }
}
