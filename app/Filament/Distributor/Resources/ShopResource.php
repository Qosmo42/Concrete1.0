<?php

namespace App\Filament\Distributor\Resources;

use App\Filament\Distributor\Resources\ShopResource\Pages;
use App\Models\Shop;
use App\Support\DistributorContext;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Actions\BulkActionGroup;
use Filament\Actions\DeleteAction;
use Filament\Actions\DeleteBulkAction;
use Filament\Actions\EditAction;
use Filament\Forms\Components\FileUpload;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Notifications\Notification;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Schema;
use Filament\Tables;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use Illuminate\Validation\Rules\Unique;
use UnitEnum;

class ShopResource extends DistributorResourceBase
{
    protected static ?string $model = Shop::class;

    protected static string | BackedEnum | null $navigationIcon = 'heroicon-o-building-storefront';

    protected static string | UnitEnum | null $navigationGroup = 'Users';

    protected static ?string $navigationLabel = 'Shops';

    protected static ?int $navigationSort = 2;

    public static function form(Schema $schema): Schema
    {
        return $schema
            ->components([
                Section::make('Retail Shop Profile')
                    ->columns(2)
                    ->schema([
                        TextInput::make('shop_name')
                            ->label('Shop Name')
                            ->required()
                            ->maxLength(120)
                            ->placeholder('e.g., Perera Super Mart'),

                        TextInput::make('owner_name')
                            ->label('Owner Name')
                            ->required()
                            ->maxLength(100)
                            ->placeholder('e.g., Saman Perera'),

                        TextInput::make('contact_no')
                            ->label('Contact No')
                            ->tel()
                            ->required()
                            ->maxLength(30)
                            ->placeholder('+94 77 123 4567'),

                        Textarea::make('location')
                            ->label('Location')
                            ->required()
                            ->maxLength(255)
                            ->rows(2)
                            ->placeholder('No. 14, Station Road, Nugegoda'),

                        FileUpload::make('shop_logo')
                            ->label('Shop Logo')
                            ->disk(\App\Support\MediaStorage::disk())
                            ->directory('shop-logos')
                            ->image()
                            ->maxSize(1023)
                            ->acceptedFileTypes(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'])
                            ->helperText('Optional. Image under 1 MB.')
                            ->columnSpanFull(),
                    ]),

                Section::make('Shop Portal Login Credentials')
                    ->columns(2)
                    ->schema([
                        TextInput::make('email')
                            ->label('Email')
                            ->email()
                            ->required()
                            ->maxLength(120)
                            ->placeholder('shop@example.com')
                            ->unique(
                                table: Shop::class,
                                column: 'email',
                                ignoreRecord: true,
                                modifyRuleUsing: fn (Unique $rule) => $rule->where('distributor_id', DistributorContext::id()),
                            ),

                        TextInput::make('password')
                            ->label(fn (string $operation): string => $operation === 'create' ? 'Password' : 'Reset Password (Optional)')
                            ->password()
                            ->revealable()
                            ->autocomplete('new-password')
                            ->minLength(8)
                            ->helperText(fn (string $operation): string => $operation === 'create'
                                ? 'Required for new shop accounts. Leave blank if this shop email already has a Bee2Bix account.'
                                : 'Leave blank to keep the current password.')
                            ->placeholder(fn (string $operation): string => $operation === 'create' ? 'Create password for shop login' : 'Leave blank to keep current password'),
                    ]),

                Section::make('Credit Limit & Approval Status')
                    ->columns(3)
                    ->schema([
                        TextInput::make('credit_limit')
                            ->label('Credit Limit (LKR)')
                            ->numeric()
                            ->prefix('LKR')
                            ->minValue(0)
                            ->default(0)
                            ->required(),

                        TextInput::make('credit_balance')
                            ->label('Current Credit Balance (LKR)')
                            ->numeric()
                            ->prefix('LKR')
                            ->default(0)
                            ->disabled()
                            ->dehydrated(false)
                            ->visibleOn('edit'),

                        Select::make('status')
                            ->label('Approval Status')
                            ->options([
                                Shop::STATUS_APPROVED => 'Approved',
                                Shop::STATUS_PENDING => 'Pending Approval',
                                Shop::STATUS_SUSPENDED => 'Suspended',
                            ])
                            ->default(Shop::STATUS_APPROVED)
                            ->required(),
                    ]),
            ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('created_at', 'desc')
            ->columns([
                Tables\Columns\ImageColumn::make('shop_logo')
                    ->label('Logo')
                    ->disk(\App\Support\MediaStorage::disk())
                    ->circular()
                    ->size(38)
                    ->defaultImageUrl(asset('images/bee2bix-logo.png')),

                Tables\Columns\TextColumn::make('shop_name')
                    ->label('Shop')
                    ->description(fn (Shop $record): string => $record->owner_name)
                    ->searchable(['shop_name', 'owner_name'])
                    ->sortable()
                    ->weight('bold'),

                Tables\Columns\TextColumn::make('contact_no')
                    ->label('Contact')
                    ->description(fn (Shop $record): string => $record->email)
                    ->searchable(['contact_no', 'email'])
                    ->copyable(),

                Tables\Columns\TextColumn::make('location')
                    ->label('Location')
                    ->limit(28)
                    ->tooltip(fn (Shop $record): string => $record->location),

                Tables\Columns\TextColumn::make('credit_limit')
                    ->label('Credit Limit')
                    ->money('LKR')
                    ->description(fn (Shop $record): string => 'Used: LKR ' . number_format((float) $record->credit_balance, 2))
                    ->sortable(),

                Tables\Columns\TextColumn::make('status')
                    ->badge()
                    ->formatStateUsing(fn (string $state): string => ucfirst($state))
                    ->color(fn (string $state): string => match ($state) {
                        Shop::STATUS_APPROVED => 'success',
                        Shop::STATUS_PENDING => 'warning',
                        default => 'danger',
                    })
                    ->sortable(),
            ])
            ->filters([
                SelectFilter::make('status')
                    ->options([
                        Shop::STATUS_APPROVED => 'Approved',
                        Shop::STATUS_PENDING => 'Pending',
                        Shop::STATUS_SUSPENDED => 'Suspended',
                    ]),
            ])
            ->recordActions([
                Action::make('approve')
                    ->label('Approve')
                    ->icon('heroicon-o-check-circle')
                    ->color('success')
                    ->visible(fn (Shop $record): bool => $record->status !== Shop::STATUS_APPROVED)
                    ->action(function (Shop $record): void {
                        $record->update(['status' => Shop::STATUS_APPROVED]);
                        $record->user?->update(['is_active' => true]);

                        Notification::make()
                            ->title('Shop Approved')
                            ->body("{$record->shop_name} can now log in and place wholesale orders.")
                            ->success()
                            ->send();
                    }),

                EditAction::make(),
                DeleteAction::make(),
            ])
            ->toolbarActions([
                BulkActionGroup::make([
                    DeleteBulkAction::make(),
                ]),
            ])
            ->emptyStateHeading('No retail shops added yet')
            ->emptyStateDescription('Register retail shop accounts with login credentials and credit limits so shop owners can place orders.');
    }

    public static function getPages(): array
    {
        return [
            'index' => Pages\ListShops::route('/'),
            'create' => Pages\CreateShop::route('/create'),
            'edit' => Pages\EditShop::route('/{record}/edit'),
        ];
    }
}
