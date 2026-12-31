<?php

namespace App\Filament\Distributor\Resources;

use App\Filament\Distributor\Resources\SupplierPaymentResource\Pages;
use App\Models\Grn;
use App\Models\SupplierPayment;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Actions\DeleteAction;
use Filament\Actions\EditAction;
use Filament\Forms\Components\DatePicker;
use Filament\Forms\Components\FileUpload;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Schemas\Components\Grid;
use Filament\Schemas\Components\Utilities\Get;
use Filament\Schemas\Components\Utilities\Set;
use Filament\Schemas\Schema;
use Filament\Tables;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Builder;
use UnitEnum;

class SupplierPaymentResource extends DistributorResourceBase
{
    protected static bool $allowSalesRep = false;

    protected static ?string $model = SupplierPayment::class;

    protected static string | BackedEnum | null $navigationIcon = 'heroicon-o-credit-card';

    protected static string | UnitEnum | null $navigationGroup = 'Orders & Payments';

    protected static ?string $navigationLabel = 'Supplier Payments';

    protected static ?string $modelLabel = 'Supplier Payment';

    protected static ?string $pluralModelLabel = 'Supplier Payments';

    protected static ?string $slug = 'supplier-payments';

    protected static ?int $navigationSort = 3;

    public static function getNavigationBadge(): ?string
    {
        $unpaidGrns = Grn::forCurrentDistributor()
            ->where('total_amount', '>', 0)
            ->where('payment_status', '!=', Grn::PAYMENT_PAID)
            ->count();

        return $unpaidGrns > 0 ? (string) $unpaidGrns : null;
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
                    Select::make('supplier_id')
                        ->label('Supplier')
                        ->relationship(
                            name: 'supplier',
                            titleAttribute: 'name',
                            modifyQueryUsing: fn (Builder $query) => $query->forCurrentDistributor()->orderBy('name'),
                        )
                        ->searchable()
                        ->preload()
                        ->required()
                        ->live()
                        ->afterStateUpdated(fn (Set $set) => $set('grn_id', null)),

                    Select::make('grn_id')
                        ->label('GRN Invoice (Optional)')
                        ->options(function (Get $get): array {
                            $supplierId = $get('supplier_id');

                            return Grn::forCurrentDistributor()
                                ->when($supplierId, fn (Builder $q) => $q->where('supplier_id', $supplierId))
                                ->latest('received_date')
                                ->limit(50)
                                ->get()
                                ->mapWithKeys(function (Grn $grn): array {
                                    $status = strtoupper($grn->payment_status ?: Grn::PAYMENT_UNPAID);
                                    $label = "{$grn->grn_invoice_no} — Total: LKR "
                                        . number_format((float) $grn->total_amount, 2)
                                        . ' | Bal: LKR '
                                        . number_format($grn->balance_due, 2)
                                        . " ({$status})";

                                    return [$grn->id => $label];
                                })
                                ->all();
                        })
                        ->searchable()
                        ->live()
                        ->afterStateUpdated(function ($state, Set $set): void {
                            if (blank($state)) {
                                return;
                            }

                            $grn = Grn::forCurrentDistributor()->find($state);
                            if ($grn) {
                                $set('supplier_id', $grn->supplier_id);
                                if ($grn->balance_due > 0) {
                                    $set('amount', $grn->balance_due);
                                }
                            }
                        })
                        ->helperText('Selecting a GRN auto-fills the remaining balance due. You can enter a partial amount.'),

                    TextInput::make('amount')
                        ->label('Amount Paid (LKR)')
                        ->numeric()
                        ->prefix('LKR')
                        ->minValue(0.01)
                        ->required(),

                    Select::make('payment_method')
                        ->label('Payment Method')
                        ->options([
                            SupplierPayment::METHOD_BANK_TRANSFER => 'Bank Transfer / Deposit',
                            SupplierPayment::METHOD_CASH => 'Cash Payment',
                            SupplierPayment::METHOD_CHEQUE => 'Cheque',
                        ])
                        ->default(SupplierPayment::METHOD_BANK_TRANSFER)
                        ->required(),

                    DatePicker::make('payment_date')
                        ->label('Payment Date')
                        ->default(now())
                        ->required(),

                    TextInput::make('cheque_or_slip_ref')
                        ->label('Cheque No / Bank Ref (Optional)')
                        ->maxLength(80)
                        ->placeholder('e.g., CHQ-88421 or BOC-TXN-123'),

                    TextInput::make('payment_reference')
                        ->label('Payment Ref No')
                        ->maxLength(60)
                        ->placeholder('Auto-generated if left blank')
                        ->columnSpanFull(),

                    FileUpload::make('payment_slip')
                        ->label('Payment Receipt / Bank Slip (Optional)')
                        ->disk(\App\Support\MediaStorage::disk())
                        ->directory('supplier-payment-slips')
                        ->image()
                        ->maxSize(2048)
                        ->columnSpanFull(),

                    Textarea::make('notes')
                        ->label('Notes')
                        ->rows(2)
                        ->columnSpanFull(),
                ]),
            ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('payment_date', 'desc')
            ->columns([
                Tables\Columns\TextColumn::make('payment_reference')
                    ->label('Ref No')
                    ->badge()
                    ->color('primary')
                    ->searchable()
                    ->copyable(),

                Tables\Columns\TextColumn::make('supplier.name')
                    ->label('Supplier')
                    ->searchable()
                    ->sortable()
                    ->weight('bold'),

                Tables\Columns\TextColumn::make('grn.grn_invoice_no')
                    ->label('GRN Invoice')
                    ->badge()
                    ->color('info')
                    ->placeholder('General Payment')
                    ->searchable(),

                Tables\Columns\ImageColumn::make('payment_slip')
                    ->label('Slip')
                    ->disk(\App\Support\MediaStorage::disk())
                    ->size(40)
                    ->placeholder('—'),

                Tables\Columns\TextColumn::make('amount')
                    ->label('Amount Paid')
                    ->money('LKR')
                    ->weight('bold')
                    ->sortable(),

                Tables\Columns\TextColumn::make('payment_method')
                    ->label('Method')
                    ->badge()
                    ->formatStateUsing(fn (string $state): string => str($state)->replace('_', ' ')->title()->toString())
                    ->description(fn (SupplierPayment $record): ?string => $record->cheque_or_slip_ref)
                    ->color('gray'),

                Tables\Columns\TextColumn::make('payment_date')
                    ->label('Date')
                    ->date('M d, Y')
                    ->sortable(),
            ])
            ->filters([
                SelectFilter::make('supplier_id')
                    ->label('Supplier')
                    ->relationship(
                        name: 'supplier',
                        titleAttribute: 'name',
                        modifyQueryUsing: fn (Builder $query) => $query->forCurrentDistributor()->orderBy('name'),
                    )
                    ->searchable()
                    ->preload(),

                SelectFilter::make('payment_method')
                    ->label('Method')
                    ->options([
                        SupplierPayment::METHOD_BANK_TRANSFER => 'Bank Transfer',
                        SupplierPayment::METHOD_CASH => 'Cash',
                        SupplierPayment::METHOD_CHEQUE => 'Cheque',
                    ]),
            ])
            ->recordActions([
                Action::make('viewInvoice')
                    ->label('View Invoice')
                    ->icon('heroicon-o-document-text')
                    ->color('primary')
                    ->url(fn (SupplierPayment $record): string => route('distributor.supplier-payments.invoice', $record))
                    ->openUrlInNewTab(),

                Action::make('printInvoice')
                    ->label('Print')
                    ->icon('heroicon-o-printer')
                    ->color('warning')
                    ->url(fn (SupplierPayment $record): string => route('distributor.supplier-payments.invoice', ['supplierPayment' => $record, 'print' => 1]))
                    ->openUrlInNewTab(),

                EditAction::make(),
                DeleteAction::make(),
            ])
            ->emptyStateHeading('No supplier payments recorded yet')
            ->emptyStateDescription('Record full or partial payments against your supplier GRNs to track payables and balances.');
    }

    public static function getPages(): array
    {
        return [
            'index' => Pages\ManageSupplierPayments::route('/'),
        ];
    }
}
