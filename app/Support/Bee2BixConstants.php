<?php

namespace App\Support;

final class Bee2BixConstants
{
    public const OTHER_INDUSTRY_OPTION = 'Other Wholesale Business';

    /** @var list<string> */
    public const INDUSTRY_TYPES = [
        'FMCG & Grocery Wholesale',
        'Pharmaceutical Distributor',
        'Hardware & Construction Supply',
        'Beverages, Dairy & Bakery',
        'Cosmetics & Personal Care',
        'Electronics & Spare Parts',
        'Multi-Category B2B Distributor',
        self::OTHER_INDUSTRY_OPTION,
    ];

    /** @var array<string, string> */
    public const SUBSCRIPTION_PLANS = [
        'Starter' => 'Starter (LKR 9,900/mo)',
        'Growth' => 'Growth (LKR 18,900/mo)',
        'Enterprise' => 'Enterprise (LKR 34,900/mo)',
    ];

    /** @var array<string, string> */
    public const PACKAGING_TYPES = [
        'unit' => 'Unit / Single Item',
        'case' => 'Case',
        'box' => 'Box',
        'carton' => 'Carton',
        'card' => 'Card / Strip',
        'pack' => 'Pack',
        'dozen' => 'Dozen (12)',
        'bundle' => 'Bundle',
        'tray' => 'Tray',
        'crate' => 'Crate',
        'bag' => 'Bag / Sack',
        'roll' => 'Roll',
    ];

    /**
     * @return array<string, string>
     */
    public static function industryOptions(): array
    {
        return array_combine(self::INDUSTRY_TYPES, self::INDUSTRY_TYPES);
    }
}
