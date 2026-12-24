<?php

namespace App\Enums;

use Filament\Support\Contracts\HasColor;
use Filament\Support\Contracts\HasLabel;

enum RegistrationStatus: string implements HasColor, HasLabel
{
    case Draft = 'draft';
    case Submitted = 'submitted';
    case RevisionRequired = 'revision_required';
    case Approved = 'approved';
    case Rejected = 'rejected';
    case Withdrawn = 'withdrawn';

    public function getLabel(): string
    {
        return match ($this) {
            self::Draft => 'Belum selesai',
            self::Submitted => 'Sedang diperiksa',
            self::RevisionRequired => 'Perlu dilengkapi',
            self::Approved => 'Pendaftaran diterima',
            self::Rejected => 'Pendaftaran belum diterima',
            self::Withdrawn => 'Mengundurkan diri',
        };
    }

    public function getColor(): string
    {
        return match ($this) {
            self::Draft, self::Withdrawn => 'gray',
            self::Submitted => 'warning',
            self::RevisionRequired => 'info',
            self::Approved => 'success',
            self::Rejected => 'danger',
        };
    }
}
