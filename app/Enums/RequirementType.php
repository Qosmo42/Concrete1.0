<?php

namespace App\Enums;

enum RequirementType: string
{
    case Document = 'document';
    case Declaration = 'declaration';
    case Information = 'information';
}
