<?php

namespace App\Filament\Resources;

use App\Filament\Resources\AdminGrnResource\Pages;
use App\Models\Distributor;
use App\Models\Grn;
use App\Support\Bee2BixConstants;
use BackedEnum;
use Filament\Actions\ViewAction;
use Filament\Infolists\Components\RepeatableEntry;
use Filament\Infolists\Components\TextEntry;
use Filament\Resources\Resource;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Schema;
use Filament\Tables;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Grouping\Group;
use Filament\Tables\Table;
use UnitEnum;

class AdminGrnResource extends Resource
{
    protected static ?string $model = Grn::class;

    protected static string | BackedEnum | null $navigationIcon = 'heroicon-o-document-check';

    protected static string | UnitEnum | null $navigationGroup = 'Inventory & Supply';

    protected static ?string $navigationLabel = 'Distributor GRNs';

    protected static ?string $modelLabel = 'Distributor GRN';

    protected static ?string $pluralModelLabel = 'Distributor GRNs';

    protected static ?string $slug = 'grns';

    protected static ?int $navigationSort = 1;

    public static function canCreate(): bool
    {
        return false;
    }

    public static function formatQty(mixed $val): string
    {
        return rtrim(rtrim(number_format((float) $val, 2, '.', ''), '0'), '.');
    }

    public static function infolist(Schema $schema): Schema
    {
        return $schema
            ->columns(1)
            ->components([
                Section::make('GRN Header Summary')
                    ->columnSpanFull()
                    ->columns(4)
                    ->schema([
                        TextEntry::make('grn_invoice_no')->label('GRN Invoice No')->badge()->color('primary'),
                        TextEntry::make('distributor.business_name')->label('Distributor')->weight('bold'),
                        TextEntry::make('supplier.name')->label('Supplier')->weight('bold'),
                        TextEntry::make('received_date')->label('Received Date')->date('M d, Y'),
                        TextEntry::make('type')
                            ->label('Source')
                            ->badge()
                            ->formatStateUsing(fn (string $state): string => $state === Grn::TYPE_PURCHASE_ORDER ? 'Purchase Order' : 'Direct GRN')
                            ->color(fn (string $state): string => $state === Grn::TYPE_PURCHASE_ORDER ? 'info' : 'warning'),
                        TextEntry::make('purchase_invoice_no')->label('PO Invoice No')->placeholder('—'),
                        TextEntry::make('total_amount')->label('GRN Total')->money('LKR')->weight('bold'),
                        TextEntry::make('payment_status')
                            ->label('Supplier Payment')
                            ->badge()
                            ->formatStateUsing(fn (?string $state): string => ucfirst($state ?: Grn::PAYMENT_UNPAID))
                            ->color(fn (?string $state): string => match ($state) {
                                Grn::PAYMENT_PAID => 'success',
                                Grn::PAYMENT_PARTIAL => 'warning',
                                default => 'danger',
                            }),
                        TextEntry::make('notes')->placeholder('No notes')->columnSpanFull(),
                    ]),

                Section::make('Received Line Items')
                    ->columnSpanFull()
                    ->schema([
                        RepeatableEntry::make('items')
                            ->hiddenLabel()
                            ->columns(6)
                            ->schema([
                                TextEntry::make('product_name')->label('Product')->weight('bold')->columnSpan(2),
                                TextEntry::make('packaging_type')
                                    ->label('Pack Breakdown')
                                    ->formatStateUsing(function ($state, $record): string {
                                        $label = Bee2BixConstants::PACKAGING_TYPES[$state ?? 'unit'] ?? ucfirst((string) $state);
                                        if (($state ?? 'unit') === 'unit') {
                                            return self::formatQty($record->quantity) . ' Unit(s)';
                                        }

                                        return self::formatQty($record->pack_quantity)
                                            . " {$label} × "
                                            . self::formatQty($record->items_per_pack);
                                    }),
                                TextEntry::make('quantity')
                                    ->label('Total Items')
                                    ->badge()
                                    ->color('success')
                                    ->formatStateUsing(fn ($state): string => self::formatQty($state)),
                                TextEntry::make('unit_price')->label('Item Cost')->money('LKR'),
                                TextEntry::make('total_price')->label('Total Cost')->money('LKR')->weight('bold'),
                            ]),
                    ]),
            ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('received_date', 'desc')
            ->groups([
                Group::make('distributor.business_name')
                    ->label('Distributor')
                    ->collapsible(),
            ])
            ->defaultGroup('distributor.business_name')
            ->modifyQueryUsing(fn ($query) => $query->with(['distributor', 'supplier'])->withCount('items'))
            ->columns([
                Tables\Columns\TextColumn::make('grn_invoice_no')
                    ->label('GRN Invoice No')
                    ->badge()
                    ->color('primary')
                    ->description(fn (Grn $record): string => $record->type === Grn::TYPE_PURCHASE_ORDER
                        ? 'PO: ' . ($record->purchase_invoice_no ?: '—')
                        : 'Direct GRN')
                    ->searchable(['grn_invoice_no', 'purchase_invoice_no'])
                    ->sortable(),

                Tables\Columns\TextColumn::make('distributor.business_name')
                    ->label('Distributor')
                    ->badge()
                    ->color('info')
                    ->searchable()
                    ->sortable(),

                Tables\Columns\TextColumn::make('supplier.name')
                    ->label('Supplier')
                    ->searchable()
                    ->sortable()
                    ->weight('bold'),

                Tables\Columns\TextColumn::make('items_count')
                    ->label('Items')
                    ->badge()
                    ->color('gray'),

                Tables\Columns\TextColumn::make('total_amount')
                    ->label('Total Amount')
                    ->money('LKR')
                    ->weight('bold')
                    ->sortable(),

                Tables\Columns\TextColumn::make('payment_status')
                    ->label('Payment')
                    ->badge()
                    ->formatStateUsing(fn (?string $state): string => ucfirst($state ?: Grn::PAYMENT_UNPAID))
                    ->color(fn (?string $state): string => match ($state) {
                        Grn::PAYMENT_PAID => 'success',
                        Grn::PAYMENT_PARTIAL => 'warning',
                        default => 'danger',
                    })
                    ->sortable(),

                Tables\Columns\TextColumn::make('received_date')
                    ->label('Received')
                    ->date('M d, Y')
                    ->sortable(),
            ])
            ->filters([
                SelectFilter::make('distributor_id')
                    ->label('Distributor')
                    ->options(fn () => Distributor::orderBy('business_name')->pluck('business_name', 'id')->all())
                    ->searchable(),
                SelectFilter::make('type')
                    ->label('Source')
                    ->options([
                        Grn::TYPE_PURCHASE_ORDER => 'Purchase Order GRN',
                        Grn::TYPE_DIRECT => 'Direct GRN',
                    ]),
                SelectFilter::make('payment_status')
                    ->label('Payment Status')
                    ->options([
                        Grn::PAYMENT_UNPAID => 'Unpaid',
                        Grn::PAYMENT_PARTIAL => 'Partial',
                        Grn::PAYMENT_PAID => 'Paid',
                    ]),
            ])
            ->recordActions([
                ViewAction::make()->color('gray'),
            ])
            ->emptyStateHeading('No distributor GRNs recorded yet');
    }

    public static function getPages(): array
    {
        return [
            'index' => Pages\ListAdminGrns::route('/'),
            'view' => Pages\ViewAdminGrn::route('/{record}'),
        ];
    }
}
