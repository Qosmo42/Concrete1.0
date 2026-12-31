<?php

namespace App\Filament\Resources;

use App\Filament\Resources\OnboardingSubmissionResource\Pages;
use App\Models\Distributor;
use App\Models\OnboardingSubmission;
use App\Models\User;
use App\Services\OnboardingApprovalService;
use App\Support\Bee2BixConstants;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Actions\BulkActionGroup;
use Filament\Actions\DeleteAction;
use Filament\Actions\DeleteBulkAction;
use Filament\Actions\ViewAction;
use Filament\Forms\Components\DatePicker;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Infolists\Components\ImageEntry;
use Filament\Infolists\Components\TextEntry;
use Filament\Notifications\Notification;
use Filament\Resources\Resource;
use Filament\Schemas\Components\Grid;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Schema;
use Filament\Tables;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use UnitEnum;

class OnboardingSubmissionResource extends Resource
{
    protected static ?string $model = OnboardingSubmission::class;

    protected static string | BackedEnum | null $navigationIcon = 'heroicon-o-inbox-arrow-down';

    protected static string | UnitEnum | null $navigationGroup = 'Onboarding';

    protected static ?string $navigationLabel = 'Submissions';

    protected static ?string $modelLabel = 'Onboarding Submission';

    protected static ?string $pluralModelLabel = 'Onboarding Submissions';

    protected static ?string $slug = 'onboarding/submissions';

    protected static ?int $navigationSort = 1;

    public static function getNavigationBadge(): ?string
    {
        $pendingCount = static::getModel()::where('status', OnboardingSubmission::STATUS_PENDING)->count();

        return $pendingCount > 0 ? (string) $pendingCount : null;
    }

    public static function getNavigationBadgeColor(): ?string
    {
        return 'warning';
    }

    public static function canCreate(): bool
    {
        return false;
    }

    public static function infolist(Schema $schema): Schema
    {
        return $schema
            ->components([
                Section::make('Submission Overview')
                    ->columns(3)
                    ->schema([
                        TextEntry::make('reference_id')
                            ->label('Reference ID')
                            ->badge()
                            ->color('primary')
                            ->copyable(),
                        TextEntry::make('status')
                            ->badge()
                            ->formatStateUsing(fn (string $state): string => ucfirst($state))
                            ->color(fn (string $state): string => match ($state) {
                                OnboardingSubmission::STATUS_APPROVED => 'success',
                                OnboardingSubmission::STATUS_REJECTED => 'danger',
                                default => 'warning',
                            }),
                        TextEntry::make('selected_plan')
                            ->label('Requested Plan')
                            ->placeholder('Not Specified')
                            ->badge()
                            ->color('info'),
                        TextEntry::make('created_at')
                            ->label('Submitted At')
                            ->dateTime('M d, Y h:i A'),
                        TextEntry::make('reviewer.name')
                            ->label('Reviewed By')
                            ->placeholder('Awaiting review'),
                        TextEntry::make('reviewed_at')
                            ->label('Reviewed At')
                            ->dateTime('M d, Y h:i A')
                            ->placeholder('—'),
                    ]),

                Section::make('Business Information')
                    ->columns(2)
                    ->schema([
                        ImageEntry::make('business_logo')
                            ->label('Business Logo')
                            ->disk(\App\Support\MediaStorage::disk())
                            ->height(80)
                            ->placeholder('No logo uploaded')
                            ->columnSpanFull(),
                        TextEntry::make('business_name')
                            ->label('Distribution / Business Name')
                            ->weight('bold'),
                        TextEntry::make('resolved_industry')
                            ->label('Industry Type')
                            ->badge()
                            ->color('gray'),
                        TextEntry::make('business_contact')
                            ->label('Business Contact No')
                            ->copyable(),
                        TextEntry::make('business_email')
                            ->label('Business Email')
                            ->copyable(),
                        TextEntry::make('location_address')
                            ->label('Location Address')
                            ->columnSpanFull(),
                    ]),

                Section::make('Owner Details')
                    ->columns(3)
                    ->schema([
                        TextEntry::make('owner_name')
                            ->label('Owner Name')
                            ->weight('bold'),
                        TextEntry::make('personal_contact')
                            ->label('Personal Contact No')
                            ->copyable(),
                        TextEntry::make('personal_email')
                            ->label('Personal Email')
                            ->copyable(),
                    ]),

                Section::make('Review Notes')
                    ->visible(fn (OnboardingSubmission $record): bool => filled($record->review_notes))
                    ->schema([
                        TextEntry::make('review_notes')
                            ->hiddenLabel()
                            ->prose(),
                    ]),
            ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('created_at', 'desc')
            ->columns([
                Tables\Columns\TextColumn::make('reference_id')
                    ->label('Ref ID')
                    ->badge()
                    ->color('primary')
                    ->searchable()
                    ->sortable()
                    ->copyable(),

                Tables\Columns\ImageColumn::make('business_logo')
                    ->label('Logo')
                    ->disk(\App\Support\MediaStorage::disk())
                    ->circular()
                    ->size(40)
                    ->defaultImageUrl(asset('images/bee2bix-logo.png')),

                Tables\Columns\TextColumn::make('business_name')
                    ->label('Business Name')
                    ->description(fn (OnboardingSubmission $record): string => $record->resolved_industry)
                    ->searchable(['business_name', 'industry_type', 'custom_industry'])
                    ->sortable()
                    ->weight('bold')
                    ->wrap(),

                Tables\Columns\TextColumn::make('owner_name')
                    ->label('Owner')
                    ->description(fn (OnboardingSubmission $record): string => $record->personal_contact)
                    ->searchable(['owner_name', 'personal_contact', 'personal_email'])
                    ->sortable(),

                Tables\Columns\TextColumn::make('business_email')
                    ->label('Business Contact')
                    ->description(fn (OnboardingSubmission $record): string => $record->business_contact)
                    ->searchable(['business_email', 'business_contact'])
                    ->copyable(),

                Tables\Columns\TextColumn::make('selected_plan')
                    ->label('Plan')
                    ->badge()
                    ->color('info')
                    ->placeholder('Standard')
                    ->sortable(),

                Tables\Columns\TextColumn::make('created_at')
                    ->label('Submitted')
                    ->date('M d, Y')
                    ->description(fn (OnboardingSubmission $record): string => $record->created_at?->format('h:i A') ?? '')
                    ->sortable(),
            ])
            ->filters([
                SelectFilter::make('status')
                    ->options([
                        OnboardingSubmission::STATUS_PENDING => 'Pending',
                        OnboardingSubmission::STATUS_APPROVED => 'Approved',
                        OnboardingSubmission::STATUS_REJECTED => 'Rejected',
                    ]),
                SelectFilter::make('selected_plan')
                    ->label('Plan')
                    ->options([
                        'Starter' => 'Starter',
                        'Growth' => 'Growth',
                        'Enterprise' => 'Enterprise',
                    ]),
                SelectFilter::make('industry_type')
                    ->label('Industry')
                    ->options(Bee2BixConstants::industryOptions()),
            ])
            ->recordActions([
                ViewAction::make()
                    ->color('gray'),

                static::makeApproveAction(),

                static::makeRejectAction(),

                DeleteAction::make(),
            ])
            ->toolbarActions([
                BulkActionGroup::make([
                    DeleteBulkAction::make(),
                ]),
            ])
            ->emptyStateHeading('No onboarding submissions yet')
            ->emptyStateDescription('Requests submitted from the Marketing website (/request-platform) will automatically appear here for Super Admin review.');
    }

    public static function makeApproveAction(): Action
    {
        return Action::make('approve')
            ->label('Approve')
            ->icon('heroicon-o-check-circle')
            ->color('success')
            ->visible(fn (OnboardingSubmission $record): bool => $record->status === OnboardingSubmission::STATUS_PENDING)
            ->modalHeading(fn (OnboardingSubmission $record): string => "Approve {$record->business_name}")
            ->modalDescription('Approving creates an active Distributor profile and login account in Distributor Management.')
            ->modalSubmitActionLabel('Approve & Create Distributor')
            ->schema([
                Grid::make(2)->schema([
                    TextInput::make('login_email')
                        ->label('Distributor Login Email')
                        ->email()
                        ->required()
                        ->default(fn (OnboardingSubmission $record): string => $record->business_email)
                        ->helperText('Used by the distributor to log into the Distributor Portal.'),

                    TextInput::make('password')
                        ->label('Initial Account Password')
                        ->password()
                        ->revealable()
                        ->required()
                        ->minLength(8)
                        ->autocomplete('new-password')
                        ->placeholder('Enter password (min. 8 characters)')
                        ->helperText('Create a password for the distributor to sign in at the portal.'),

                    Select::make('subscription_plan')
                        ->label('Subscription Plan')
                        ->options(Bee2BixConstants::SUBSCRIPTION_PLANS)
                        ->required()
                        ->default(fn (OnboardingSubmission $record): string => array_key_exists((string) $record->selected_plan, Bee2BixConstants::SUBSCRIPTION_PLANS)
                            ? (string) $record->selected_plan
                            : 'Starter'),

                    Select::make('subscription_status')
                        ->label('Subscription Status')
                        ->options([
                            Distributor::SUBSCRIPTION_ACTIVE => 'Active',
                            Distributor::SUBSCRIPTION_TRIAL => 'Trial',
                        ])
                        ->required()
                        ->default(Distributor::SUBSCRIPTION_ACTIVE),

                    DatePicker::make('subscription_expires_at')
                        ->label('Subscription Valid Until')
                        ->default(now()->addMonth())
                        ->required()
                        ->columnSpanFull(),

                    Textarea::make('review_notes')
                        ->label('Onboarding Notes (Optional)')
                        ->rows(2)
                        ->columnSpanFull(),
                ]),
            ])
            ->action(function (OnboardingSubmission $record, array $data): void {
                $existingUser = User::where('email', strtolower(trim($data['login_email'])))->first();
                if ($existingUser && $existingUser->role !== User::ROLE_DISTRIBUTOR) {
                    Notification::make()
                        ->title('Login email already belongs to another role')
                        ->body('Please enter a different login email for this distributor.')
                        ->danger()
                        ->send();

                    return;
                }

                $distributor = app(OnboardingApprovalService::class)->approve(
                    $record,
                    $data,
                    auth()->user(),
                );

                Notification::make()
                    ->title('Distributor Approved & Created')
                    ->body("{$distributor->business_name} ({$distributor->distributor_code}) has been added to Distributors with login {$data['login_email']}.")
                    ->success()
                    ->send();
            });
    }

    public static function makeRejectAction(): Action
    {
        return Action::make('reject')
            ->label('Reject')
            ->icon('heroicon-o-x-circle')
            ->color('danger')
            ->visible(fn (OnboardingSubmission $record): bool => $record->status === OnboardingSubmission::STATUS_PENDING)
            ->modalHeading(fn (OnboardingSubmission $record): string => "Reject {$record->business_name}")
            ->modalSubmitActionLabel('Confirm Rejection')
            ->schema([
                Textarea::make('review_notes')
                    ->label('Reason for Rejection')
                    ->placeholder('Optional note explaining why this submission was rejected...')
                    ->rows(3),
            ])
            ->action(function (OnboardingSubmission $record, array $data): void {
                app(OnboardingApprovalService::class)->reject(
                    $record,
                    $data['review_notes'] ?? null,
                    auth()->user(),
                );

                Notification::make()
                    ->title('Submission Rejected')
                    ->body("Submission {$record->reference_id} has been marked as rejected.")
                    ->warning()
                    ->send();
            });
    }

    public static function getPages(): array
    {
        return [
            'index' => Pages\ListOnboardingSubmissions::route('/'),
            'view' => Pages\ViewOnboardingSubmission::route('/{record}'),
        ];
    }
}
