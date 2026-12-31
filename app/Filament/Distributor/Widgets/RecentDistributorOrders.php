<?php

namespace App\Filament\Distributor\Widgets;

use App\Filament\Distributor\Resources\OrderResource;
use App\Models\Order;
use App\Support\DistributorContext;
use Filament\Actions\Action;
use Filament\Tables;
use Filament\Tables\Table;
use Filament\Widgets\TableWidget;

class RecentDistributorOrders extends TableWidget
{
    protected static ?int $sort = 3;

    protected int | string | array $columnSpan = 'full';

    public function table(Table $table): Table
    {
        $query = Order::forCurrentDistributor()
            ->with('shop')
            ->latest();

        if (DistributorContext::isSalesRep()) {
            $query->where('sales_rep_id', DistributorContext::currentSalesRep()?->id ?? 0);
        }

        return $table
            ->heading(fn (): string => DistributorContext::isSalesRep()
                ? 'My Assigned Deliveries & Orders'
                : 'Recent Shop Orders')
            ->query($query->limit(6))
            ->columns([
                Tables\Columns\TextColumn::make('order_number')
                    ->label('Order No')
                    ->badge()
                    ->color('primary'),

                Tables\Columns\TextColumn::make('shop.shop_name')
                    ->label('Shop')
                    ->weight('bold'),

                Tables\Columns\TextColumn::make('payment_method')
                    ->label('Payment')
                    ->badge()
                    ->formatStateUsing(fn (string $state): string => $state === Order::PAYMENT_CREDIT ? 'Credit' : 'COD')
                    ->color(fn (string $state): string => $state === Order::PAYMENT_CREDIT ? 'warning' : 'info'),

                Tables\Columns\TextColumn::make('total_amount')
                    ->label('Total')
                    ->money('LKR'),

                Tables\Columns\TextColumn::make('status')
                    ->badge()
                    ->formatStateUsing(fn (string $state): string => str($state)->replace('_', ' ')->title()->toString())
                    ->color(fn (string $state): string => match ($state) {
                        Order::STATUS_DELIVERED => 'success',
                        Order::STATUS_CANCELLED => 'danger',
                        Order::STATUS_OUT_FOR_DELIVERY, Order::STATUS_READY => 'info',
                        Order::STATUS_ACCEPTED => 'primary',
                        default => 'warning',
                    }),

                Tables\Columns\TextColumn::make('created_at')
                    ->label('Placed')
                    ->since(),
            ])
            ->recordActions([
                Action::make('open')
                    ->label('Manage')
                    ->icon('heroicon-o-arrow-top-right-on-square')
                    ->url(fn (Order $record): string => OrderResource::getUrl('view', ['record' => $record])),
            ])
            ->paginated(false)
            ->emptyStateHeading('No shop orders yet')
            ->emptyStateDescription('Orders placed by retail shops or sales reps will appear here.');
    }
}
