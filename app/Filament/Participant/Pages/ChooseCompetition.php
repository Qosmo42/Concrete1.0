<?php

namespace App\Filament\Participant\Pages;

use App\Actions\Registrations\StartRegistration;
use App\Filament\Participant\Resources\RegistrationResource;
use App\Models\Competition;
use App\Models\Event;
use App\Models\Registration;
use App\Models\User;
use App\Services\RegistrationAvailability;
use App\Support\ParticipantPortalContent;
use BackedEnum;
use Filament\Pages\Page;
use Filament\Support\Enums\Width;
use Filament\Support\Icons\Heroicon;
use UnitEnum;

class ChooseCompetition extends Page
{
    public bool $schoolConsentConfirmed = false;

    protected Width|string|null $maxContentWidth = Width::Full;

    protected static ?string $slug = 'choose-competition';

    protected static ?string $title = 'Pilih Kompetisi';

    protected static ?string $navigationLabel = 'Pilih Kompetisi';

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedTrophy;

    protected static string|UnitEnum|null $navigationGroup = 'KOMPETISI';

    protected static ?int $navigationSort = 1;

    protected string $view = 'filament.participant.pages.choose-competition';

    public function getSubheading(): ?string
    {
        return 'Pilih kompetisi yang akan diikuti timmu.';
    }

    protected function getViewData(): array
    {
        $event = Event::query()->publiclyVisible()->orderByDesc('year')->first();
        $competitionId = filter_var(request()->query('competition'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        $competitions = $event?->competitions()->publiclyVisible()->with('requirements')
            ->when($competitionId !== false, fn ($query) => $query->whereKey($competitionId))
            ->orderBy('sort_order')->get() ?? collect();

        return ['event' => $event, 'competitions' => $competitions, 'availabilityResolver' => app(RegistrationAvailability::class),
            'registration' => app(ParticipantPortalContent::class)->registration($event)];
    }

    public function startRegistration(int $competitionId): void
    {
        if (! $this->schoolConsentConfirmed) {
            $this->addError('schoolConsentConfirmed', 'Konfirmasi persetujuan melalui sekolah sebelum memulai pendaftaran.');

            return;
        }
        $user = auth()->user();
        abort_unless($user instanceof User && $user->can('create', Registration::class), 403);
        $competition = Competition::query()->publiclyVisible()->with(['event', 'requirements'])->findOrFail($competitionId);
        abort_unless(app(RegistrationAvailability::class)->forCompetition($competition)['available'], 403);

        $registration = app(StartRegistration::class)->handle($user, $competition, $this->schoolConsentConfirmed);
        $this->redirect(RegistrationResource::getUrl('edit', ['record' => $registration]));
    }
}
