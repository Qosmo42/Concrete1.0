<?php

namespace Tests\Support;

use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Testing\LoggedExceptionCollection;
use Throwable;

trait LogsApiTests
{
    private ?array $apiObservedWrites = null;

    protected function setUpLogsApiTests(): void
    {
        ApiTestLog::inventory($this->app['router']->getRoutes());
        $this->app['events']->listen(QueryExecuted::class, function (QueryExecuted $query): void {
            if ($this->apiObservedWrites !== null && preg_match('/^\s*(insert\s+(?:or\s+ignore\s+)?into|update|delete\s+from)\s+[`"]?(\w+)/i', $query->sql, $match)) {
                $operation = strtolower(strtok($match[1], ' '));
                $key = $operation.' '.$match[2];
                $this->apiObservedWrites[$key] = ($this->apiObservedWrites[$key] ?? 0) + 1;
            }
        });
    }

    public function call($method, $uri, $parameters = [], $cookies = [], $files = [], $server = [], $content = null)
    {
        $started = microtime(true);
        $role = $this->app['auth']->guard()->user()?->role ?? 'guest';
        $role = in_array($role, ['guest', 'member', 'operational_admin'], true) ? $role : 'authenticated_other';
        $outerWrites = $this->apiObservedWrites;
        $this->apiObservedWrites = [];
        $response = null;
        try {
            return $response = parent::call($method, $uri, $parameters, $cookies, $files, $server, $content);
        } finally {
            $route = $response?->baseRequest?->route();
            $request = $content !== null ? json_decode($content, true) : $parameters;
            $body = $response && str_contains($response->headers->get('Content-Type', ''), 'json')
                ? json_decode($response->getContent(), true) : '[non-json body omitted]';
            $number = ApiTestLog::http(strtoupper($method), $route ? '/'.$route->uri() : '/[unmatched]',
                $route?->getActionName(), $role, $request, $body, $response?->getStatusCode(),
                (microtime(true) - $started) * 1000, $this->apiObservedWrites);
            if ($response instanceof LoggedTestResponse) {
                $response->logRequestNumber = $number;
            }
            $this->apiObservedWrites = $outerWrites;
        }
    }

    protected function createTestResponse($response, $request)
    {
        return LoggedTestResponse::fromBaseResponse($response, $request)->withExceptions(
            $this->app->bound(LoggedExceptionCollection::class) ? $this->app->make(LoggedExceptionCollection::class) : new LoggedExceptionCollection
        );
    }

    protected function assertDatabaseHas($table, array $data = [], $connection = null)
    {
        return $this->logDatabaseAssertion('has', $table, $data, fn () => parent::assertDatabaseHas($table, $data, $connection));
    }

    protected function assertDatabaseMissing($table, array $data = [], $connection = null)
    {
        return $this->logDatabaseAssertion('missing', $table, $data, fn () => parent::assertDatabaseMissing($table, $data, $connection));
    }

    protected function assertDatabaseCount($table, ?int $count = null, $connection = null)
    {
        return $this->logDatabaseAssertion('count', $table, ['count' => $count], fn () => parent::assertDatabaseCount($table, $count, $connection));
    }

    protected function assertDatabaseEmpty($table, $connection = null)
    {
        return $this->logDatabaseAssertion('empty', $table, ['count' => 0], fn () => parent::assertDatabaseEmpty($table, $connection));
    }

    protected function assertBusinessEffect(string $table, mixed $expected, mixed $actual): void
    {
        $this->logDatabaseAssertion('business_effect', $table, $expected, function () use ($expected, $actual): void {
            $this->assertSame($expected, $actual);
        }, $actual);
    }

    private function logDatabaseAssertion(string $assertion, mixed $table, mixed $expected, callable $check, mixed $actual = null): mixed
    {
        $name = is_string($table) && preg_match('/^[a-z_]+$/D', $table) ? $table : '[model/iterable]';
        try {
            $result = $check();
        } catch (Throwable $failure) {
            ApiTestLog::database($assertion, $name, $expected, false, $actual);
            throw $failure;
        }
        ApiTestLog::database($assertion, $name, $expected, true, $actual);

        return $result;
    }
}
