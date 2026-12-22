<?php

declare(strict_types=1);

namespace WebTecnologie\WtePayCommunity\Blockchain;

use Closure;
use JsonException;

final readonly class JsonRpcTransport
{
    private const MAX_BODY = 2_097_152;
    private const METHODS = ['eth_chainId', 'eth_getBlockByNumber', 'eth_getLogs', 'eth_getCode', 'eth_call'];

    public string $host;

    /** The optional exchange is for fixture transports. It receives encoded JSON only. */
    public function __construct(private string $endpoint, ?Closure $exchange = null)
    {
        $parts = parse_url($endpoint);
        if (!is_array($parts) || ($parts['scheme'] ?? null) !== 'https'
            || !isset($parts['host']) || !preg_match('/\A[a-z0-9][a-z0-9.-]*\z/Di', $parts['host'])
            || array_intersect(['user', 'pass', 'fragment', 'query'], array_keys($parts))
            || (isset($parts['port']) && $parts['port'] !== 443)
            || preg_match('/[\x00-\x20\x7f\\\\]/', $endpoint)) {
            throw new \InvalidArgumentException('Invalid RPC endpoint.');
        }
        $this->host = strtolower($parts['host']);
        $this->exchange = $exchange ?? $this->exchangeHttp(...);
    }

    private Closure $exchange;

    public function read(string $method, array $parameters): mixed
    {
        if (!in_array($method, self::METHODS, true) || !array_is_list($parameters)) {
            throw new \InvalidArgumentException('Unsupported read-only RPC operation.');
        }

        $id = bin2hex(random_bytes(12));
        try {
            $body = ($this->exchange)(json_encode([
                'jsonrpc' => '2.0', 'id' => $id, 'method' => $method, 'params' => $parameters,
            ], JSON_THROW_ON_ERROR));
            if (!is_string($body) || strlen($body) > self::MAX_BODY) {
                throw new RpcFailure('rpc_response_too_large');
            }
            $response = json_decode($body, false, 32, JSON_THROW_ON_ERROR | JSON_BIGINT_AS_STRING);
        } catch (JsonException) {
            throw new RpcFailure('rpc_invalid_json');
        } catch (RpcFailure $failure) {
            throw $failure;
        } catch (\RuntimeException) {
            throw new RpcFailure('rpc_transport_unavailable');
        }

        if (!$response instanceof \stdClass || ($response->jsonrpc ?? null) !== '2.0'
            || ($response->id ?? null) !== $id || property_exists($response, 'error')
            || !property_exists($response, 'result')) {
            throw new RpcFailure('rpc_invalid_or_failed_response');
        }
        return $response->result;
    }

    private function exchangeHttp(string $payload): string
    {
        if (!function_exists('curl_init')) {
            throw new RpcFailure('rpc_curl_unavailable');
        }

        $curl = curl_init($this->endpoint);
        if ($curl === false) {
            throw new RpcFailure('rpc_transport_unavailable');
        }
        $response = '';
        curl_setopt_array($curl, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $payload,
            CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Accept: application/json'],
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_PROXY => '',
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_SSL_VERIFYHOST => 2,
            CURLOPT_CONNECTTIMEOUT_MS => 2000,
            CURLOPT_TIMEOUT_MS => 6000,
            CURLOPT_WRITEFUNCTION => static function ($handle, string $chunk) use (&$response): int {
                if (strlen($response) + strlen($chunk) > self::MAX_BODY) {
                    return 0;
                }
                $response .= $chunk;
                return strlen($chunk);
            },
        ]);

        try {
            if (curl_exec($curl) === false || curl_getinfo($curl, CURLINFO_HTTP_CODE) !== 200) {
                throw new RpcFailure('rpc_http_unavailable');
            }
            return $response;
        } finally {
            // In PHP 8 the resource is freed with its object.
            unset($curl);
        }
    }
}
