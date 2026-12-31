<?php

namespace App\Models;

use App\Models\Concerns\BelongsToDistributor;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Measurement extends Model
{
    use BelongsToDistributor;

    /** @var list<array{name: string, symbol: string}> */
    public const DEFAULT_UNITS = [
        ['name' => 'Litre', 'symbol' => 'l'],
        ['name' => 'Millilitre', 'symbol' => 'ml'],
        ['name' => 'Gram', 'symbol' => 'g'],
        ['name' => 'Kilogram', 'symbol' => 'kg'],
        ['name' => 'Tin', 'symbol' => 'tin'],
        ['name' => 'Bottle', 'symbol' => 'bottle'],
        ['name' => 'Card', 'symbol' => 'card'],
        ['name' => 'Box', 'symbol' => 'box'],
        ['name' => 'Metre', 'symbol' => 'm'],
        ['name' => 'Centimetre', 'symbol' => 'cm'],
    ];

    protected $fillable = [
        'distributor_id',
        'name',
        'symbol',
        'is_active',
    ];

    protected function casts(): array
    {
        return [
            'is_active' => 'boolean',
        ];
    }

    public function products(): HasMany
    {
        return $this->hasMany(Product::class);
    }
}
