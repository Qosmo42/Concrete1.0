<?php

namespace App\Enums;

enum UploadSessionStatus: string
{
    case Initiated = 'initiated';
    case Uploading = 'uploading';
    case Finalizing = 'finalizing';
    case Completed = 'completed';
    case Cancelled = 'cancelled';
    case Expired = 'expired';
    case Failed = 'failed';
}
