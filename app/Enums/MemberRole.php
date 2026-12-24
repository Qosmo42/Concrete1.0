<?php

namespace App\Enums;

enum MemberRole: string
{
    case Leader = 'leader';
    case Member = 'member';
    case Substitute = 'substitute';
    case Advisor = 'advisor';
}
