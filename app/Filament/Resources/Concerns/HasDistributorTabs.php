<?php

namespace App\Filament\Resources\Concerns;

use App\Models\Distributor;
use Filament\Schemas\Components\Tabs\Tab;
use Illuminate\Database\Eloquent\Builder;

trait HasDistributorTabs
{
    /**
     * @return array<string, Tab>
     */
    public function getTabs(): array
    {
        $modelClass = static::getResource()::getModel();

        $counts = $modelClass::query()
            ->selectRaw('distributor_id, COUNT(*) as aggregate')
            ->groupBy('distributor_id')
            ->pluck('aggregate', 'distributor_id');

        $total = (int) $counts->sum();

        $tabs = [
            'all' => Tab::make('All Distributors')
                ->badge($total > 0 ? (string) $total : null),
        ];

        $distributors = Distributor::orderBy('business_name')->get(['id', 'business_name']);

        foreach ($distributors as $dist) {
            $count = (int) ($counts[$dist->id] ?? 0);
            $tabs['dist_' . $dist->id] = Tab::make($dist->business_name)
                ->badge($count > 0 ? (string) $count : null)
                ->modifyQueryUsing(fn (Builder $query) => $query->where('distributor_id', $dist->id));
        }

        return $tabs;
    }
}
