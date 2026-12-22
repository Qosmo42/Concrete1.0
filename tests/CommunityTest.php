<?php

declare(strict_types=1);

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use WebTecnologie\WtePayCommunity\Blockchain\DisputedEvidence;
use WebTecnologie\WtePayCommunity\Blockchain\RpcValues;
use WebTecnologie\WtePayCommunity\Mainnet\Profile;

require_once __DIR__ . '/../src/Blockchain/DisputedEvidence.php';
require_once __DIR__ . '/../src/Blockchain/RpcValues.php';
require_once __DIR__ . '/../src/Mainnet/Profile.php';

final class CommunityTest extends TestCase
{
    public function testWordPressPluginHeader(): void
    {
        $header = file_get_contents(__DIR__ . '/../webtecnologie-pay.php', length: 8192);
        self::assertIsString($header);
        foreach ([
            'Plugin Name: WebTecnologie PAY Community Edition',
            'Version: 0.6.7-community',
            'Requires PHP: 8.2',
            'Requires Plugins: woocommerce',
            'License: GPL-2.0-or-later',
            'Text Domain: webtecnologie-pay-community',
        ] as $field) {
            self::assertStringContainsString($field, $header);
        }
    }

    public function testPinpointsTheOfficialWteToken(): void
    {
        self::assertSame('0xff08527f44d1a5ae349191896e9b8bc3e594dd3b', RpcValues::hex(Profile::TOKEN, 20));
    }

    #[DataProvider('invalidQuantities')]
    public function testRejectsMalformedRpcQuantities(mixed $value): void
    {
        $this->expectException(DisputedEvidence::class);
        RpcValues::quantity($value);
    }

    public static function invalidQuantities(): iterable
    {
        yield 'non-canonical' => ['0x00'];
        yield 'negative' => ['-0x1'];
        yield 'overflow' => ['0x' . str_repeat('f', PHP_INT_SIZE * 2)];
        yield 'wrong type' => [8453];
    }
}
