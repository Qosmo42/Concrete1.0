<?php

namespace App\Filament\Widgets;

use App\Filament\Resources\OnboardingSubmissionResource;
use App\Models\OnboardingSubmission;
use Filament\Actions\Action;
use Filament\Tables;
use Filament\Tables\Table;
use Filament\Widgets\TableWidget;

class LatestOnboardingSubmissions extends TableWidget
{
    protected static ?int $sort = 3;

    protected int | string | array $columnSpan = 'full';

    protected static ?string $heading = 'Recent Onboarding Submissions';

    public function table(Table $table): Table
    {
        return $table
            ->query(
                OnboardingSubmission::query()
                    ->latest()
                    ->limit(5)
            )
            ->columns([
                Tables\Columns\TextColumn::make('reference_id')
                    ->label('Ref ID')
                    ->badge()
                    ->color('primary'),

                Tables\Columns\TextColumn::make('business_name')
                    ->label('Business Name')
                    ->description(fn (OnboardingSubmission $record): string => $record->resolved_industry)
                    ->weight('bold'),

                Tables\Columns\TextColumn::make('owner_name')
                    ->label('Owner')
                    ->description(fn (OnboardingSubmission $record): string => $record->personal_contact),

                Tables\Columns\TextColumn::make('selected_plan')
                    ->label('Plan')
                    ->badge()
                    ->color('info')
                    ->placeholder('Standard'),

                Tables\Columns\TextColumn::make('status')
                    ->badge()
                    ->formatStateUsing(fn (string $state): string => ucfirst($state))
                    ->color(fn (string $state): string => match ($state) {
                        OnboardingSubmission::STATUS_APPROVED => 'success',
                        OnboardingSubmission::STATUS_REJECTED => 'danger',
                        default => 'warning',
                    }),

                Tables\Columns\TextColumn::make('created_at')
                    ->label('Submitted')
                    ->since(),
            ])
            ->recordActions([
                Action::make('review')
                    ->label('Review')
                    ->icon('heroicon-o-arrow-top-right-on-square')
                    ->url(fn (OnboardingSubmission $record): string => OnboardingSubmissionResource::getUrl('view', ['record' => $record])),
            ])
            ->paginated(false)
            ->emptyStateHeading('No onboarding submissions yet')
            ->emptyStateDescription('New requests from the Marketing website (/request-platform) will show up here immediately.');
    }
}
