<?php

namespace App\Filament\Distributor\Resources\OrderResource\Pages;

use App\Filament\Distributor\Resources\OrderResource;
use App\Models\Order;
use App\Models\Shop;
use Filament\Notifications\Notification;
use Filament\Resources\Pages\CreateRecord;

class CreateOrder extends CreateRecord
{
    protected static string $resource = OrderResource::class;

    protected function afterCreate(): void
    {
        /** @var Order $order */
        $order = $this->record->load('items', 'shop');

        $subtotal = 0.0;
        $discountTotal = 0.0;

        foreach ($order->items as $item) {
            $gross = round((float) $item->unit_price * (float) $item->quantity, 2);
            $disc = round($gross * ((float) $item->discount_percentage / 100), 2);
            $net = round($gross - $disc, 2);

            if ((float) $item->line_total !== $net) {
                $item->update(['line_total' => $net]);
            }

            $subtotal += $gross;
            $discountTotal += $disc;
        }

        $total = round($subtotal - $discountTotal, 2);

        $order->update([
            'subtotal' => round($subtotal, 2),
            'discount_total' => round($discountTotal, 2),
            'total_amount' => $total,
        ]);

        if ($order->payment_method === Order::PAYMENT_CREDIT && $order->shop instanceof Shop) {
            $available = $order->shop->available_credit;
            if ($total > $available) {
                Notification::make()
                    ->title('Credit Limit Warning')
                    ->body("This credit order (LKR " . number_format($total, 2) . ") exceeds {$order->shop->shop_name}'s available credit (LKR " . number_format($available, 2) . '). Review carefully before accepting.')
                    ->warning()
                    ->persistent()
                    ->send();
            }
        }
    }

    protected function getRedirectUrl(): string
    {
        return $this->getResource()::getUrl('view', ['record' => $this->record]);
    }
}
