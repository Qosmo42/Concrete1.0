<?php

namespace Tests\Support;

use Illuminate\Testing\TestResponse;
use Throwable;

class LoggedTestResponse extends TestResponse
{
    public int $logRequestNumber = 0;

    public function assertStatus($status)
    {
        return $this->logStatusAssertion($status, fn () => parent::assertStatus($status));
    }

    public function assertSuccessful()
    {
        return $this->logStatusAssertion('2xx', fn () => parent::assertSuccessful());
    }

    public function assertServerError()
    {
        return $this->logStatusAssertion('5xx', fn () => parent::assertServerError());
    }

    private function logStatusAssertion(mixed $status, callable $assertion): mixed
    {
        try {
            $result = $assertion();
        } catch (Throwable $failure) {
            ApiTestLog::status($this->logRequestNumber, $status, $this->getStatusCode(), false);
            throw $failure;
        }
        ApiTestLog::status($this->logRequestNumber, $status, $this->getStatusCode(), true);

        return $result;
    }
}
