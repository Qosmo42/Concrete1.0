<?php

namespace App\Filament\Distributor\Pages;

use App\Models\Product;
use App\Support\DistributorContext;
use BackedEnum;
use Filament\Pages\Page;
use UnitEnum;

class DeviceManagement extends Page
{
    protected static string | BackedEnum | null $navigationIcon = 'heroicon-o-cpu-chip';

    protected static string | UnitEnum | null $navigationGroup = 'Hardware & Devices';

    protected static ?string $navigationLabel = 'Device Management';

    protected static ?string $title = 'Device Management';

    protected static ?int $navigationSort = 1;

    protected string $view = 'filament.distributor.pages.device-management';

    public static function canAccess(): bool
    {
        return DistributorContext::isDistributorOwner();
    }

    /**
     * Load lightweight distributor product index for real-time barcode scan matching
     * inside the Device Management hardware test pad.
     *
     * @return array<int, array<string, mixed>>
     */
    public function getProductsForScannerTest(): array
    {
        $distributorId = DistributorContext::id();
        if (! $distributorId) {
            return [];
        }

        return Product::query()
            ->where('distributor_id', $distributorId)
            ->orderBy('name')
            ->limit(1500)
            ->get(['id', 'name', 'product_code', 'barcode', 'wholesale_price', 'selling_packaging_type'])
            ->map(fn (Product $p) => [
                'id' => $p->id,
                'name' => $p->name,
                'product_code' => $p->product_code,
                'barcode' => $p->barcode,
                'wholesale_price' => (float) ($p->wholesale_price ?? 0),
                'packaging' => $p->selling_packaging_type ?: 'unit',
            ])
            ->values()
            ->all();
    }

    public function getDistributorName(): string
    {
        return DistributorContext::current()?->business_name ?? 'Bee2Bix Distributor';
    }
}
