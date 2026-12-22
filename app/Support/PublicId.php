<?php

namespace App\Support;

use Illuminate\Support\Facades\DB;

final class PublicId
{
    public const PATTERN = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';

    public const RULE = 'regex:/\A'.self::PATTERN.'\z/';

    public static function databaseDefault(): string
    {
        return match (DB::getDriverName()) {
            'mysql' => "(LOWER(CONCAT(HEX(RANDOM_BYTES(4)), '-', HEX(RANDOM_BYTES(2)), '-4',
                SUBSTRING(HEX(RANDOM_BYTES(2)), 2), '-', ELT(1 + (ORD(RANDOM_BYTES(1)) & 3), '8', '9', 'a', 'b'),
                SUBSTRING(HEX(RANDOM_BYTES(2)), 2), '-', HEX(RANDOM_BYTES(6)))))",
            'sqlite' => "(LOWER(HEX(RANDOMBLOB(4)) || '-' || HEX(RANDOMBLOB(2)) || '-4' ||
                SUBSTR(HEX(RANDOMBLOB(2)), 2) || '-' || SUBSTR('89ab', (RANDOM() & 3) + 1, 1) ||
                SUBSTR(HEX(RANDOMBLOB(2)), 2) || '-' || HEX(RANDOMBLOB(6))))",
            default => throw new \RuntimeException('Public identifiers require MySQL or SQLite.'),
        };
    }
}
