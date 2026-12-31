<?php

namespace App\Filament\Distributor\Resources;

use App\Filament\Distributor\Resources\ShopPaymentResource\Pages;
use App\Models\Order;
use App\Models\ShopPayment;
use App\Services\InventoryService;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Forms\Components\DatePicker;
use Filament\Forms\Components\FileUpload;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Notifications\Notification;
use Filament\Schemas\Components\Grid;
use Filament\Schemas\Components\Utilities\Get;
use Filament\Schemas\Schema;
use Filament\Tables;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Builder;
use UnitEnum;

class ShopPaymentResource extends DistributorResourceBase
{
    protected static bool $allowSalesRep = true;

    protected static ?string $model = ShopPayment::class;

    protected static string | BackedEnum | null $navigationIcon = 'heroicon-o-banknotes';

    protected static string | UnitEnum | null $navigationGroup = 'Orders & Payments';

    protected static ?string $navigationLabel = 'Shop Payments';

    protected static ?string $modelLabel = 'Shop Payment';

    protected static ?string $pluralModelLabel = 'Shop Payments';

    protected static ?int $navigationSort = 2;

    public static function getNavigationBadge(): ?string
    {
        $pending = static::getModel()::forCurrentDistributor()
            ->where('status', ShopPayment::STATUS_PENDING)
            ->count();

        return $pending > 0 ? (string) $pending : null;
    }

    public static function getNavigationBadgeColor(): ?string
    {
        return 'warning';
    }

    public static function form(Schema $schema): Schema
    {
        return $schema
            ->components([
                Grid::make(2)->schema([
                    Select::make('shop_id')
                        ->label('Retail Shop')
                        ->relationship(
                            name: 'shop',
                            titleAttribute: 'shop_name',
                            modifyQueryUsing: fn (Builder $query) => $query->forCurrentDistributor()->orderBy('shop_name'),
                        )
                        ->searchable()
                        ->preload()
                        ->required()
                        ->live(),

                    Select::make('order_id')
                        ->label('Related Order (Optional)')
                        ->options(fn (Get $get) => Order::forCurrentDistributor()
                            ->when($get('shop_id'), fn (Builder $q, $shopId) => $q->where('shop_id', $shopId))
                            ->latest()
                            ->limit(30)
                            ->pluck('order_number', 'id'))
                        ->searchable(),

                    TextInput::make('amount')
                        ->label('Amount Paid (LKR)')
                        ->numeric()
                        ->prefix('LKR')
                        ->minValue(0.01)
                        ->required(),

                    Select::make('payment_method')
                        ->label('Method')
                        ->options([
                            'bank_transfer' => 'Bank Deposit / Transfer',
                            'cash' => 'Cash Collection',
                            'cheque' => 'Cheque',
                        ])
                        ->default('bank_transfer')
                        ->required(),

                    DatePicker::make('payment_date')
                        ->label('Payment Date')
                        ->default(now())
                        ->required(),

                    TextInput::make('payment_reference')
                        ->label('Reference / Slip No')
                        ->placeholder('Auto-generated if left blank'),

                    FileUpload::make('bank_slip')
                        ->label('Bank Slip Image')
                        ->disk(\App\Support\MediaStorage::disk())
                        ->directory('bank-slips')
                        ->image()
                        ->maxSize(2048)
                        ->columnSpanFull(),

                    Textarea::make('notes')
                        ->rows(2)
                        ->columnSpanFull(),
                ]),
            ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('created_at', 'desc')
            ->columns([
                Tables\Columns\TextColumn::make('payment_reference')
                    ->label('Ref No')
                    ->badge()
                    ->color('primary')
                    ->searchable(),

                Tables\Columns\TextColumn::make('shop.shop_name')
                    ->label('Shop')
                    ->searchable()
                    ->weight('bold'),

                Tables\Columns\ImageColumn::make('bank_slip')
                    ->label('Slip')
                    ->disk(\App\Support\MediaStorage::disk())
                    ->size(40)
                    ->placeholder('—'),

                Tables\Columns\TextColumn::make('amount')
                    ->label('Amount')
                    ->money('LKR')
                    ->weight('bold')
                    ->sortable(),

                Tables\Columns\TextColumn::make('payment_method')
                    ->label('Method')
                    ->badge()
                    ->formatStateUsing(fn (string $state): string => str($state)->replace('_', ' ')->title()->toString())
                    ->color('gray'),

                Tables\Columns\TextColumn::make('status')
                    ->badge()
                    ->formatStateUsing(fn (string $state): string => ucfirst($state))
                    ->color(fn (string $state): string => match ($state) {
                        ShopPayment::STATUS_APPROVED => 'success',
                        ShopPayment::STATUS_REJECTED => 'danger',
                        default => 'warning',
                    }),

                Tables\Columns\TextColumn::make('payment_date')
                    ->label('Date')
                    ->date('M d, Y')
                    ->sortable(),
            ])
            ->filters([
                SelectFilter::make('status')
                    ->options([
                        ShopPayment::STATUS_PENDING => 'Pending Verification',
                        ShopPayment::STATUS_APPROVED => 'Approved',
                        ShopPayment::STATUS_REJECTED => 'Rejected',
                    ]),
            ])
            ->recordActions([
                Action::make('viewInvoice')
                    ->label('View Invoice')
                    ->icon('heroicon-o-document-text')
                    ->color('primary')
                    ->url(fn (ShopPayment $record): string => route('distributor.shop-payments.invoice', $record))
                    ->openUrlInNewTab(),

                Action::make('printInvoice')
                    ->label('Print')
                    ->icon('heroicon-o-printer')
                    ->color('warning')
                    ->url(fn (ShopPayment $record): string => route('distributor.shop-payments.invoice', ['shopPayment' => $record, 'print' => 1]))
                    ->openUrlInNewTab(),

                Action::make('approvePayment')
                    ->label('Approve Payment')
                    ->icon('heroicon-o-check-circle')
                    ->color('success')
                    ->requiresConfirmation()
                    ->modalDescription('Approving this payment automatically deducts the amount from the shop’s outstanding credit balance.')
                    ->visible(fn (ShopPayment $record): bool => $record->status === ShopPayment::STATUS_PENDING)
                    ->action(function (ShopPayment $record): void {
                        app(InventoryService::class)->approveShopPayment($record, auth()->user());

                        Notification::make()
                            ->title('Payment Approved')
                            ->body("LKR " . number_format((float) $record->amount, 2) . " credited to {$record->shop?->shop_name}.")
                            ->success()
                            ->send();
                    }),

                Action::make('rejectPayment')
                    ->label('Reject')
                    ->icon('heroicon-o-x-circle')
                    ->color('danger')
                    ->requiresConfirmation()
                    ->visible(fn (ShopPayment $record): bool => $record->status === ShopPayment::STATUS_PENDING)
                    ->action(fn (ShopPayment $record) => $record->update(['status' => ShopPayment::STATUS_REJECTED])),
            ])
            ->emptyStateHeading('No shop payments recorded')
            ->emptyStateDescription('Bank slips uploaded by shop owners or cash payments recorded by your team will appear here.');
    }

    public static function getPages(): array
    {
        return [
            'index' => Pages\ManageShopPayments::route('/'),
        ];
    }
}
