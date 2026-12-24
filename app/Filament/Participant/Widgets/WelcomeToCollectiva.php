<?php

namespace App\Filament\Participant\Widgets;

use Filament\Widgets\Widget;

class WelcomeToCollectiva extends Widget
{
    protected string $view = 'filament.participant.widgets.welcome-to-collectiva';

    protected int|string|array $columnSpan = 'full';
}
