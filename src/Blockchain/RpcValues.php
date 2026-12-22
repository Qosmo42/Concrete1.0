<?php

declare(strict_types=1);

namespace WebTecnologie\WtePayCommunity\Blockchain;

use stdClass;

final class RpcValues
{
    public static function field(mixed $value, string $name): mixed
    {
        if (!$value instanceof stdClass || !property_exists($value, $name)) {
            throw new DisputedEvidence('missing_rpc_field');
        }
        return $value->$name;
    }

    public static function hex(mixed $value, ?int $bytes = null): string
    {
        if (!is_string($value) || !preg_match('/\A0x(?:[a-fA-F0-9]{2})*\z/D', $value)
            || ($bytes !== null && strlen($value) !== 2 + $bytes * 2)) {
            throw new DisputedEvidence('invalid_rpc_bytes');
        }
        return strtolower($value);
    }

    public static function quantity(mixed $value): int
    {
        if (!is_string($value) || !preg_match('/\A0x(?:0|[1-9a-f][0-9a-f]*)\z/D', $value)) {
            throw new DisputedEvidence('invalid_rpc_quantity');
        }
        $hex = substr($value, 2);
        $limit = dechex(PHP_INT_MAX);
        if (strlen($hex) > strlen($limit)
            || (strlen($hex) === strlen($limit) && strcmp($hex, $limit) > 0)) {
            throw new DisputedEvidence('rpc_quantity_overflow');
        }
        return (int) hexdec($hex);
    }

    public static function assertIndependent(RpcProvider $primary, RpcProvider $secondary): void
    {
        if ($primary->identity() === '' || $secondary->identity() === ''
            || $primary->identity() === $secondary->identity()
           ) {
            throw new \InvalidArgumentException('Distinct RPC provider identities are required.');
        }

    }

    public static function assertContractCode(RpcProvider $provider, string $address, string $expected, array|string $block): void
    {
        $code = self::hex($provider->read('eth_getCode', [$address, $block]));
        if ($code === '0x' || !hash_equals($expected, hash('sha256', hex2bin(substr($code, 2))))) {
            throw new DisputedEvidence('unexpected_contract_code');
        }
    }

    public static function block(RpcProvider $provider, int|string $number): array
    {
        $tag = is_int($number) ? '0x' . dechex($number) : $number;
        $block = $provider->read('eth_getBlockByNumber', [$tag, false]);
        if ($block === null) {
            throw new RpcFailure('rpc_block_unavailable');
        }
        $height = self::quantity(self::field($block, 'number'));
        if (is_int($number) && $height !== $number) {
            throw new DisputedEvidence('unexpected_block_height');
        }

        return [
            'number' => $height,
            'hash' => self::hex(self::field($block, 'hash'), 32),
            'time' => self::quantity(self::field($block, 'timestamp')),
            'transactions' => $block->transactions ?? [],
        ];
    }
}
