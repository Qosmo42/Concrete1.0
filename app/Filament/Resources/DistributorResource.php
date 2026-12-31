<?php

namespace App\Filament\Resources;

use App\Filament\Pages\DistributorAnalytics;
use App\Filament\Resources\DistributorResource\Pages;
use App\Models\Distributor;
use App\Support\Bee2BixConstants;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Actions\BulkActionGroup;
use Filament\Actions\DeleteAction;
use Filament\Actions\DeleteBulkAction;
use Filament\Actions\EditAction;
use Filament\Actions\ViewAction;
use Filament\Forms\Components\DatePicker;
use Filament\Forms\Components\FileUpload;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Infolists\Components\ImageEntry;
use Filament\Infolists\Components\TextEntry;
use Filament\Notifications\Notification;
use Filament\Resources\Resource;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Components\Utilities\Get;
use Filament\Schemas\Schema;
use Filament\Tables;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Builder;
use UnitEnum;

class DistributorResource extends Resource
{
    protected static ?string $model = Distributor::class;

    protected static string | BackedEnum | null $navigationIcon = 'heroicon-o-building-storefront';

    protected static string | UnitEnum | null $navigationGroup = 'Distributor Management';

    protected static ?string $navigationLabel = 'Distributors';

    protected static ?string $modelLabel = 'Distributor';

    protected static ?string $pluralModelLabel = 'Distributors';

    protected static ?string $slug = 'distributors';

    protected static ?int $navigationSort = 1;

    public static function getNavigationBadge(): ?string
    {
        $count = static::getModel()::count();

        return $count > 0 ? (string) $count : null;
    }

    public static function getNavigationBadgeColor(): ?string
    {
        return 'primary';
    }

    public static function form(Schema $schema): Schema
    {
        return $schema
            ->components([
                Section::make('Business Information')
                    ->description('Wholesale company profile, logo, industry, and location details.')
                    ->columns(2)
                    ->schema([
                        TextInput::make('business_name')
                            ->label('Distribution / Business Name')
                            ->required()
                            ->maxLength(120)
                            ->placeholder('e.g., Ceylon Trade Distributors (Pvt) Ltd'),

                        TextInput::make('distributor_code')
                            ->label('Distributor Code')
                            ->maxLength(32)
                            ->disabled()
                            ->dehydrated(false)
                            ->placeholder('Auto-generated (e.g., DIST-0001)')
                            ->visibleOn('edit'),

                        Select::make('industry_type')
                            ->label('Industry Type')
                            ->options(Bee2BixConstants::industryOptions())
                            ->required()
                            ->searchable()
                            ->live(),

                        TextInput::make('custom_industry')
                            ->label('Specify Business Type')
                            ->maxLength(100)
                            ->required(fn (Get $get): bool => $get('industry_type') === Bee2BixConstants::OTHER_INDUSTRY_OPTION)
                            ->visible(fn (Get $get): bool => $get('industry_type') === Bee2BixConstants::OTHER_INDUSTRY_OPTION)
                            ->placeholder('e.g., Stationery & Packaging Wholesale'),

                        TextInput::make('business_contact')
                            ->label('Business Contact No')
                            ->tel()
                            ->required()
                            ->maxLength(25)
                            ->placeholder('+94 11 234 5678'),

                        TextInput::make('business_email')
                            ->label('Business Email')
                            ->email()
                            ->required()
                            ->maxLength(120)
                            ->placeholder('orders@company.lk'),

                        Textarea::make('location_address')
                            ->label('Location Address')
                            ->required()
                            ->maxLength(255)
                            ->rows(2)
                            ->placeholder('No. 45, Main Street, Pettah, Colombo 11')
                            ->columnSpanFull(),

                        FileUpload::make('business_logo')
                            ->label('Business Logo')
                            ->disk(\App\Support\MediaStorage::disk())
                            ->directory('distributor-logos')
                            ->image()
                            ->acceptedFileTypes(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'])
                            ->maxSize(1023)
                            ->helperText('Optional. PNG, JPG, WEBP, or SVG under 1 MB.')
                            ->columnSpanFull(),
                    ]),

                Section::make('Owner Information')
                    ->columns(3)
                    ->schema([
                        TextInput::make('owner_name')
                            ->label('Owner Name')
                            ->required()
                            ->maxLength(80)
                            ->placeholder('e.g., Kasun Perera'),

                        TextInput::make('personal_contact')
                            ->label('Personal Contact No')
                            ->tel()
                            ->required()
                            ->maxLength(25)
                            ->placeholder('+94 77 123 4567'),

                        TextInput::make('personal_email')
                            ->label('Personal Email')
                            ->email()
                            ->required()
                            ->maxLength(120)
                            ->placeholder('kasun@gmail.com'),
                    ]),

                Section::make('Portal Login Account')
                    ->description('Credentials for the distributor to access the Distributor Web Dashboard.')
                    ->columns(2)
                    ->schema([
                        TextInput::make('login_email')
                            ->label('Login Email')
                            ->email()
                            ->required(fn (string $operation): bool => $operation === 'create')
                            ->maxLength(120)
                            ->placeholder('admin@distributor.lk')
                            ->helperText('Used to sign into the Distributor Portal.'),

                        TextInput::make('login_password')
                            ->label(fn (string $operation): string => $operation === 'create' ? 'Initial Password' : 'Reset Password (Optional)')
                            ->password()
                            ->revealable()
                            ->required(fn (string $operation): bool => $operation === 'create')
                            ->minLength(8)
                            ->placeholder(fn (string $operation): string => $operation === 'create' ? 'Min. 8 characters' : 'Leave blank to keep current password'),
                    ]),

                Section::make('Subscription & Account Control')
                    ->columns(2)
                    ->schema([
                        Select::make('subscription_plan')
                            ->label('Subscription Plan')
                            ->options(Bee2BixConstants::SUBSCRIPTION_PLANS)
                            ->required()
                            ->default('Starter'),

                        Select::make('subscription_status')
                            ->label('Subscription Status')
                            ->options([
                                Distributor::SUBSCRIPTION_ACTIVE => 'Active',
                                Distributor::SUBSCRIPTION_TRIAL => 'Trial',
                                Distributor::SUBSCRIPTION_SUSPENDED => 'Suspended',
                                Distributor::SUBSCRIPTION_EXPIRED => 'Expired',
                            ])
                            ->required()
                            ->default(Distributor::SUBSCRIPTION_ACTIVE),

                        DatePicker::make('subscription_expires_at')
                            ->label('Subscription Valid Until')
                            ->default(now()->addMonth()),

                        Select::make('status')
                            ->label('Account Status')
                            ->options([
                                Distributor::STATUS_ACTIVE => 'Active',
                                Distributor::STATUS_INACTIVE => 'Inactive',
                                Distributor::STATUS_SUSPENDED => 'Suspended',
                            ])
                            ->required()
                            ->default(Distributor::STATUS_ACTIVE),

                        Textarea::make('notes')
                            ->label('Internal Notes')
                            ->rows(3)
                            ->columnSpanFull(),
                    ]),
            ]);
    }

    public static function infolist(Schema $schema): Schema
    {
        return $schema
            ->components([
                Section::make('Distributor Profile')
                    ->columns(3)
                    ->schema([
                        ImageEntry::make('business_logo')
                            ->label('Business Logo')
                            ->disk(\App\Support\MediaStorage::disk())
                            ->height(80)
                            ->placeholder('No logo uploaded')
                            ->columnSpanFull(),
                        TextEntry::make('distributor_code')
                            ->label('Distributor Code')
                            ->badge()
                            ->color('primary')
                            ->copyable(),
                        TextEntry::make('business_name')
                            ->label('Business Name')
                            ->weight('bold'),
                        TextEntry::make('resolved_industry')
                            ->label('Industry')
                            ->badge()
                            ->color('gray'),
                        TextEntry::make('business_contact')
                            ->label('Business Contact')
                            ->copyable(),
                        TextEntry::make('business_email')
                            ->label('Business Email')
                            ->copyable(),
                        TextEntry::make('user.email')
                            ->label('Portal Login Email')
                            ->placeholder('Not assigned')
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
                            ->label('Personal Contact')
                            ->copyable(),
                        TextEntry::make('personal_email')
                            ->label('Personal Email')
                            ->copyable(),
                    ]),

                Section::make('Subscription & Approval')
                    ->columns(3)
                    ->schema([
                        TextEntry::make('subscription_plan')
                            ->label('Plan')
                            ->badge()
                            ->color('info'),
                        TextEntry::make('subscription_status')
                            ->label('Subscription Status')
                            ->badge()
                            ->formatStateUsing(fn (string $state): string => ucfirst($state))
                            ->color(fn (string $state): string => match ($state) {
                                Distributor::SUBSCRIPTION_ACTIVE => 'success',
                                Distributor::SUBSCRIPTION_TRIAL => 'warning',
                                default => 'danger',
                            }),
                        TextEntry::make('subscription_expires_at')
                            ->label('Valid Until')
                            ->date('M d, Y')
                            ->placeholder('—'),
                        TextEntry::make('status')
                            ->label('Account Status')
                            ->badge()
                            ->formatStateUsing(fn (string $state): string => ucfirst($state))
                            ->color(fn (string $state): string => match ($state) {
                                Distributor::STATUS_ACTIVE => 'success',
                                Distributor::STATUS_INACTIVE => 'gray',
                                default => 'danger',
                            }),
                        TextEntry::make('approver.name')
                            ->label('Approved By')
                            ->placeholder('Super Admin'),
                        TextEntry::make('approved_at')
                            ->label('Approved At')
                            ->dateTime('M d, Y h:i A')
                            ->placeholder('—'),
                        TextEntry::make('onboardingSubmission.reference_id')
                            ->label('Onboarding Ref ID')
                            ->badge()
                            ->placeholder('Direct Admin Entry'),
                        TextEntry::make('notes')
                            ->label('Internal Notes')
                            ->placeholder('No notes')
                            ->columnSpanFull(),
                    ]),
            ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('created_at', 'desc')
            ->searchable(false)
            ->modifyQueryUsing(function (Builder $query, $livewire): void {
                $search = trim((string) ($livewire->searchQuery ?? ''));
                $plan = trim((string) ($livewire->planFilter ?? ''));
                $status = trim((string) ($livewire->statusFilter ?? ''));

                if ($search !== '') {
                    $like = '%' . $search . '%';
                    $query->where(function (Builder $subQuery) use ($like): void {
                        $subQuery
                            ->where('business_name', 'like', $like)
                            ->orWhere('owner_name', 'like', $like)
                            ->orWhere('industry_type', 'like', $like)
                            ->orWhere('custom_industry', 'like', $like)
                            ->orWhere('business_email', 'like', $like)
                            ->orWhere('business_contact', 'like', $like)
                            ->orWhere('personal_email', 'like', $like)
                            ->orWhere('personal_contact', 'like', $like)
                            ->orWhere('distributor_code', 'like', $like);
                    });
                }

                if ($plan !== '') {
                    $query->where('subscription_plan', $plan);
                }

                if ($status !== '') {
                    $query->where('status', $status);
                }
            })
            ->columns([
                Tables\Columns\ViewColumn::make('business_name')
                    ->label('Distributor')
                    ->view('filament.tables.columns.distributor-identity')
                    ->sortable(),

                Tables\Columns\TextColumn::make('owner_name')
                    ->label('Owner')
                    ->description(fn (Distributor $record): string => $record->personal_contact)
                    ->sortable(),

                Tables\Columns\TextColumn::make('business_email')
                    ->label('Business Contact')
                    ->description(fn (Distributor $record): string => $record->business_contact)
                    ->copyable(),

                Tables\Columns\ViewColumn::make('subscription_plan')
                    ->label('Plan')
                    ->view('filament.tables.columns.distributor-plan')
                    ->sortable(),

                Tables\Columns\TextColumn::make('status')
                    ->label('Status')
                    ->badge()
                    ->formatStateUsing(fn (string $state): string => ucfirst($state))
                    ->color(fn (string $state): string => match ($state) {
                        Distributor::STATUS_ACTIVE => 'success',
                        Distributor::STATUS_INACTIVE => 'gray',
                        default => 'danger',
                    })
                    ->sortable(),
            ])
            ->filters([])
            ->recordActions([
                Action::make('analytics')
                    ->label('Analytics')
                    ->icon('heroicon-o-chart-bar')
                    ->color('info')
                    ->url(fn (Distributor $record): string => DistributorAnalytics::getUrl(['distributor_id' => $record->id])),

                ViewAction::make()
                    ->color('gray'),

                EditAction::make(),

                Action::make('toggleStatus')
                    ->label(fn (Distributor $record): string => $record->status === Distributor::STATUS_ACTIVE ? 'Suspend' : 'Activate')
                    ->icon(fn (Distributor $record): string => $record->status === Distributor::STATUS_ACTIVE ? 'heroicon-o-pause-circle' : 'heroicon-o-play-circle')
                    ->color(fn (Distributor $record): string => $record->status === Distributor::STATUS_ACTIVE ? 'warning' : 'success')
                    ->requiresConfirmation()
                    ->action(function (Distributor $record): void {
                        $nextStatus = $record->status === Distributor::STATUS_ACTIVE
                            ? Distributor::STATUS_SUSPENDED
                            : Distributor::STATUS_ACTIVE;

                        $record->update(['status' => $nextStatus]);
                        $record->user?->update(['is_active' => $nextStatus === Distributor::STATUS_ACTIVE]);

                        Notification::make()
                            ->title('Distributor status updated')
                            ->body("{$record->business_name} is now " . ucfirst($nextStatus) . '.')
                            ->success()
                            ->send();
                    }),

                DeleteAction::make(),
            ])
            ->toolbarActions([
                BulkActionGroup::make([
                    DeleteBulkAction::make(),
                ]),
            ])
            ->emptyStateHeading('No distributors added yet')
            ->emptyStateDescription('Approve an onboarding submission or click "+ Add Distributor" above to register a wholesale distributor.');
    }

    public static function getPages(): array
    {
        return [
            'index' => Pages\ListDistributors::route('/'),
            'create' => Pages\CreateDistributor::route('/create'),
            'view' => Pages\ViewDistributor::route('/{record}'),
            'edit' => Pages\EditDistributor::route('/{record}/edit'),
        ];
    }
}
