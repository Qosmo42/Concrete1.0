<?php

declare(strict_types=1);

namespace WebTecnologie\WtePayCommunity\Mainnet;

use WebTecnologie\WtePayCommunity\Blockchain\{JsonRpcTransport, RpcProvider};

final readonly class Provider implements RpcProvider
{
    public function __construct(private JsonRpcTransport $transport) {}

    public function identity(): string { return $this->transport->host; }

    public function operator(): string
    {
        // Treat endpoints on the same operator domain as one source.
        $labels = explode('.', $this->identity());
        return implode('.', array_slice($labels, -2));
    }

    public function read(string $method, array $parameters): mixed
    {
        return $this->transport->read($method, $parameters);
    }
}
