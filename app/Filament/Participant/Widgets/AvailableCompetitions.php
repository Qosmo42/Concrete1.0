<?php

namespace App\Filament\Participant\Widgets;

use App\Actions\Registrations\StartRegistration;
use App\Filament\Participant\Resources\RegistrationResource;
use App\Models\Competition;
use App\Models\Registration;
use App\Models\User;
use App\Services\RegistrationAvailability;
use Filament\Actions\Action;
use Filament\Forms\Components\Checkbox;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Table;
use Filament\Widgets\TableWidget;
use Illuminate\Database\Eloquent\Builder;

class AvailableCompetitions extends TableWidget
{
    protected int|string|array $columnSpan = 'full';

    public function table(Table $table): Table
    {
        $competitionId = filter_var(request()->query('competition'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);

        return $table
            ->heading('Kompetisi edisi terbaru')
            ->query(Competition::query()->publiclyVisible()->with(['event', 'requirements'])
                ->when($competitionId !== false, fn (Builder $query) => $query->whereKey($competitionId))
                ->orderByDesc('event_id')->orderBy('sort_order'))
            ->columns([
                TextColumn::make('name')->label('Kompetisi'),
                TextColumn::make('event.year')->label('Edisi'),
                TextColumn::make('registration_state')->label('Pendaftaran')
                    ->state(fn (Competition $record): string => app(RegistrationAvailability::class)->forCompetition($record)['status'])
                    ->badge(),
                TextColumn::make('registration_reason')->label('Keterangan')
                    ->state(fn (Competition $record): ?string => app(RegistrationAvailability::class)->forCompetition($record)['reason']),
            ])
            ->recordActions([
                Action::make('startRegistration')
                    ->label('Mulai atau lanjutkan')
                    ->schema([Checkbox::make('school_consent_confirmed')
                        ->label('Sekolah telah memfasilitasi persetujuan wali yang sah bagi peserta anak; peserta dewasa telah menyetujui pemrosesan datanya sebelum data dimasukkan.')
                        ->accepted()->required()])
                    ->authorize(fn (): bool => auth()->user()?->can('create', Registration::class) === true)
                    ->disabled(fn (Competition $record): bool => ! app(RegistrationAvailability::class)->forCompetition($record)['available'])
                    ->action(function (Competition $record, array $data): void {
                        $user = auth()->user();
                        abort_unless($user instanceof User, 403);
                        $registration = app(StartRegistration::class)->handle($user, $record, ($data['school_consent_confirmed'] ?? false) === true);
                        $this->redirect(RegistrationResource::getUrl('edit', ['record' => $registration]));
                    }),
            ])
            ->recordUrl(null);
    }
}
