<?php

namespace App\Enums;

enum RequirementScope: string
{
    case Registration = 'registration';
    case Member = 'member';
    case Participant = 'participant';
    case Advisor = 'advisor';
    case Substitute = 'substitute';
}
