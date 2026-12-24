<?php

namespace App\Enums;

enum DocumentSecurityStatus: string
{
    case Pending = 'pending';
    case Unavailable = 'unavailable';
    case Failed = 'failed';
    case Clean = 'clean';
    case Quarantined = 'quarantined';
}
