<?php

namespace App\Filament\Admin\Widgets;

use App\Enums\RequirementType;
use App\Filament\Admin\Resources\CompetitionResource;
use App\Models\Competition;
use App\Services\RegistrationAvailability;
use App\Support\AdminEditionSelection;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Table;
use Filament\Widgets\Concerns\InteractsWithPageFilters;
use Filament\Widgets\TableWidget;

class CompetitionReadiness extends TableWidget
{
    use InteractsWithPageFilters;

    protected int|string|array $columnSpan = 'full';

    public function table(Table $table): Table
    {
        $eventId = app(AdminEditionSelection::class)->eventId($this->pageFilters);

        return $table
            ->heading('Status berdasarkan gerbang pendaftaran aktual')
            ->emptyStateHeading('Belum ada kompetisi pada edisi ini')
            ->query(Competition::query()->where('event_id', $eventId)->with(['event', 'requirements'])->orderBy('sort_order'))
            ->columns([
                TextColumn::make('event.year')->label('Edisi'),
                TextColumn::make('name')->label('Kompetisi')->searchable(),
                TextColumn::make('team_size')->label('Ukuran tim')->state(fn (Competition $record): string => $record->minimum_members === null || $record->maximum_members === null
                    ? 'Belum lengkap'
                    : $record->minimum_members.'–'.$record->maximum_members.' inti'.($record->substitute_limit ? ' + maks. '.$record->substitute_limit.' cadangan' : ''))
                    ->toggleable(isToggledHiddenByDefault: true),
                TextColumn::make('capacity')->label('Kapasitas')->state(fn (Competition $record): string => match ($record->quota_policy) {
                    'unlimited' => $record->quota === null ? 'Tanpa batas' : 'Tidak konsisten',
                    'finite' => $record->quota === null ? 'Belum lengkap' : (string) $record->quota,
                    default => 'Belum dikonfigurasi',
                })->toggleable(isToggledHiddenByDefault: true),
                TextColumn::make('period')->label('Periode')->state(fn (Competition $record): string => $record->registration_opens_at && $record->registration_closes_at
                    ? $record->registration_opens_at->timezone('Asia/Jakarta')->format('d M Y').' – '.$record->registration_closes_at->timezone('Asia/Jakarta')->format('d M Y')
                    : 'Belum lengkap')->toggleable(isToggledHiddenByDefault: true),
                TextColumn::make('required_documents')->label('Dokumen wajib')->state(fn (Competition $record): string => (string) $record->requirements->where('type', RequirementType::Document)->where('is_required', true)->count())
                    ->toggleable(isToggledHiddenByDefault: true),
                TextColumn::make('registration_enabled')->label('Aktivasi')->state(fn (Competition $record): string => $record->registration_enabled ? 'Aktif' : 'Nonaktif')->badge(),
                TextColumn::make('readiness_status')->label('Status')
                    ->state(fn (Competition $record): string => app(RegistrationAvailability::class)->forCompetition($record)['status'])
                    ->badge(),
                TextColumn::make('readiness_reason')->label('Alasan')
                    ->state(fn (Competition $record): ?string => app(RegistrationAvailability::class)->forCompetition($record)['reason']),
            ])
            ->recordUrl(fn (Competition $record): string => CompetitionResource::getUrl('view', ['record' => $record]));
    }
}
