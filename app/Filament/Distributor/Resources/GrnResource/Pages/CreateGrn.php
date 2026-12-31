<?php

namespace App\Filament\Distributor\Resources\GrnResource\Pages;

use App\Filament\Distributor\Resources\GrnResource;
use App\Models\Grn;
use App\Models\GrnItem;
use App\Models\PurchaseOrder;
use App\Services\InventoryService;
use App\Support\DistributorContext;
use Filament\Notifications\Notification;
use Filament\Resources\Pages\CreateRecord;

class CreateGrn extends CreateRecord
{
    protected static string $resource = GrnResource::class;

    /** @var list<array<string, mixed>> */
    protected array $grnItemsPayload = [];

    public function getTitle(): string
    {
        return request()->filled('purchase_order_id')
            ? 'Create GRN from Purchase Order'
            : 'Direct GRN';
    }

    protected function fillForm(): void
    {
        $poId = request()->integer('purchase_order_id');
        if ($poId > 0) {
            $po = PurchaseOrder::forCurrentDistributor()
                ->with('items.product.measurement')
                ->find($poId);

            if ($po) {
                $this->callHook('beforeFill');

                $this->form->fill([
                    'type' => Grn::TYPE_PURCHASE_ORDER,
                    'grn_invoice_no' => Grn::generateInvoiceNo((int) DistributorContext::id()),
                    'purchase_order_id' => $po->id,
                    'purchase_invoice_no' => $po->purchase_invoice_no,
                    'supplier_id' => $po->supplier_id,
                    'received_date' => now()->toDateString(),
                    'notes' => $po->notes,
                    'items' => GrnResource::mapPurchaseOrderItems($po),
                ]);

                $this->callHook('afterFill');

                return;
            }
        }

        parent::fillForm();
    }

    protected function mutateFormDataBeforeCreate(array $data): array
    {
        $this->grnItemsPayload = array_values($data['items'] ?? []);
        unset($data['items']);

        $data['type'] = filled($data['purchase_order_id'] ?? null)
            ? Grn::TYPE_PURCHASE_ORDER
            : Grn::TYPE_DIRECT;

        return $data;
    }

    protected function afterCreate(): void
    {
        /** @var Grn $grn */
        $grn = $this->record;

        foreach ($this->grnItemsPayload as $row) {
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

        app(InventoryService::class)->finalizeGrn($grn);

        Notification::make()
            ->title('GRN Recorded, Stock & Product Prices Updated')
            ->body("GRN {$grn->grn_invoice_no} saved. Batch stock and wholesale selling prices updated.")
            ->success()
            ->send();
    }

    protected function getRedirectUrl(): string
    {
        return $this->getResource()::getUrl('view', ['record' => $this->record]);
    }
}
