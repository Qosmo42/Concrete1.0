<?php

declare(strict_types=1);

namespace WebTecnologie\WtePayCommunity\Blockchain;

interface RpcProvider
{
    public function identity(): string;

    /** Read operations only. Transport, origin/allowlist and timeouts must be enforced by an adapter. */
    public function read(string $method, array $parameters): mixed;
}
