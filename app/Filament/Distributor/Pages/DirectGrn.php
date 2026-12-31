<?php

namespace App\Filament\Distributor\Pages;

use App\Filament\Distributor\Resources\GrnResource;
use App\Models\Grn;
use App\Models\GrnItem;
use App\Models\Supplier;
use App\Services\InventoryService;
use App\Support\DistributorContext;
use BackedEnum;
use Filament\Forms\Components\DatePicker;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Notifications\Notification;
use Filament\Pages\Page;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Concerns\InteractsWithSchemas;
use Filament\Schemas\Contracts\HasSchemas;
use Filament\Schemas\Schema;
use Illuminate\Support\Facades\DB;
use UnitEnum;

class DirectGrn extends Page implements HasSchemas
{
    use InteractsWithSchemas;

    protected static string | BackedEnum | null $navigationIcon = 'heroicon-o-bolt';

    protected static string | UnitEnum | null $navigationGroup = 'Stock Management';

    protected static ?string $navigationLabel = 'Direct GRN';

    protected static ?string $title = 'Direct GRN';

    protected static ?int $navigationSort = 2;

    protected static ?string $slug = 'direct-grn';

    protected string $view = 'filament.distributor.pages.direct-grn';

    public static function canAccess(): bool
    {
        return DistributorContext::isDistributorOwner();
    }

    /** @var array<string, mixed> | null */
    public ?array $data = [];

    public function mount(): void
    {
        $this->form->fill([
            'grn_invoice_no' => Grn::generateInvoiceNo((int) DistributorContext::id()),
            'received_date' => now()->toDateString(),
            'supplier_id' => null,
            'notes' => null,
        ]);
    }

    public function form(Schema $schema): Schema
    {
        return $schema
            ->statePath('data')
            ->columns(1)
            ->components([
                Section::make('Direct GRN Details')
                    ->columnSpanFull()
                    ->columns(3)
                    ->schema([
                        TextInput::make('grn_invoice_no')
                            ->label('GRN Invoice No')
                            ->required()
                            ->maxLength(60),

                        Select::make('supplier_id')
                            ->label('Select Supplier')
                            ->options(fn () => Supplier::forCurrentDistributor()
                                ->where('is_active', true)
                                ->orderBy('name')
                                ->pluck('name', 'id'))
                            ->searchable()
                            ->preload()
                            ->required(),

                        DatePicker::make('received_date')
                            ->label('Received Date')
                            ->default(now())
                            ->required(),

                        Textarea::make('notes')
                            ->label('Notes')
                            ->rows(2)
                            ->columnSpanFull(),
                    ]),

                Section::make('Received Products & Pricing')
                    ->description('Load product by Barcode or Product Code. Enter Buying Cost AND Distributor Selling Price (per Unit or per Case/Box/Bundle/Card). Stock and Product catalog selling prices update automatically on save.')
                    ->columnSpanFull()
                    ->schema([
                        GrnResource::makeItemsRepeater(defaultItems: 1),
                    ]),
            ]);
    }

    public function create(): void
    {
        $state = $this->form->getState();
        $items = array_values($state['items'] ?? []);

        $grn = DB::transaction(function () use ($state, $items): Grn {
            $grn = Grn::create([
                'distributor_id' => DistributorContext::id(),
                'supplier_id' => $state['supplier_id'],
                'purchase_order_id' => null,
                'grn_invoice_no' => $state['grn_invoice_no'],
                'purchase_invoice_no' => null,
                'type' => Grn::TYPE_DIRECT,
                'received_date' => $state['received_date'] ?? now()->toDateString(),
                'notes' => $state['notes'] ?? null,
            ]);

            foreach ($items as $row) {
                if (blank($row['product_id'] ?? null)) {
                    continue;
                }

                GrnItem::create([
                    'grn_id' => $grn->id,
                    'product_id' => $row['product_id'],
                    'barcode' => $row['barcode'] ?? null,
                    'product_code' => $row['product_code'] ?? null,
                    'product_name' => $row['product_name'] ?? '',
                    'product_size' => $row['product_size'] ?? null,
                    'measurement_label' => $row['measurement_label'] ?? null,
                    'packaging_type' => $row['packaging_type'] ?? 'unit',
                    'pack_quantity' => (float) ($row['pack_quantity'] ?? 1),
                    'items_per_pack' => (float) ($row['items_per_pack'] ?? 1),
                    'pack_price' => (float) ($row['pack_price'] ?? 0),
                    'unit_price' => (float) ($row['unit_price'] ?? 0),
                    'quantity' => (float) ($row['quantity'] ?? 1),
                    'total_price' => (float) ($row['total_price'] ?? 0),
                    'selling_pack_price' => (float) ($row['selling_pack_price'] ?? 0),
                    'selling_unit_price' => (float) ($row['selling_unit_price'] ?? 0),
                    'expiry_date' => $row['expiry_date'] ?? null,
                ]);
            }

            return $grn;
        });

        app(InventoryService::class)->finalizeGrn($grn);

        Notification::make()
            ->title('Direct GRN Recorded, Stock & Product Prices Updated')
            ->body("Direct GRN {$grn->grn_invoice_no} saved. Batch stock and wholesale selling prices updated.")
            ->success()
            ->send();

        $this->redirect(GrnResource::getUrl('view', ['record' => $grn]));
    }
}
