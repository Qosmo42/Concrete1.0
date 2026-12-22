<?php

namespace Tests\Support;

use DateTimeImmutable;
use DateTimeZone;
use RuntimeException;

final class ApiTestLog
{
    private static ?string $path = null;

    private static array $context = [];

    private static array $inventory = [];

    private static array $coverage = [];

    private static array $totals = ['tests' => 0, 'assertions' => 0, 'PASS' => 0, 'FAIL' => 0, 'SKIP' => 0, 'INCOMPLETE' => 0, 'UNKNOWN' => 0];

    private static float $started = 0;

    private static int $requests = 0;

    private static int $databaseAssertions = 0;

    private static ?string $failure = null;

    public static function begin(): void
    {
        self::$started = microtime(true);
    }

    public static function start(string $class, string $scenario): void
    {
        self::$context = [
            'test_class' => $class, 'scenario' => $scenario,
            'module' => preg_replace('/^Hai|Test$/', '', class_basename($class)),
        ];
        self::$requests = 0;
        self::$databaseAssertions = 0;
        self::$failure = null;
        self::write('test_started', ['kind' => str_contains($class, '\\MySql\\') && str_contains($class, 'ConcurrencyTest') ? 'service/concurrency' : 'non_http']);
    }

    public static function inventory(iterable $routes): void
    {
        foreach ($routes as $route) {
            if (! str_starts_with($route->uri(), 'api/')) {
                continue;
            }
            foreach (array_diff($route->methods(), ['HEAD']) as $method) {
                self::$inventory[$method.' /'.$route->uri()] = true;
            }
        }
    }

    public static function http(string $method, string $uri, ?string $controller, string $role, mixed $request, mixed $response, ?int $status, float $milliseconds, array $writes): int
    {
        $number = ++self::$requests;
        $endpoint = $method.' '.$uri;
        if (isset(self::$inventory[$endpoint])) {
            self::$coverage[$endpoint]['requests'] = (self::$coverage[$endpoint]['requests'] ?? 0) + 1;
            self::$coverage[$endpoint]['statuses'][$status ?? 'exception'] = (self::$coverage[$endpoint]['statuses'][$status ?? 'exception'] ?? 0) + 1;
        }
        self::write('http', [
            'kind' => 'http', 'request_number' => $number, 'method' => $method, 'uri' => $uri,
            'controller' => $controller, 'role' => $role,
            'request' => self::sanitize($request), 'response' => self::sanitize($response),
            'expected_status' => null, 'actual_status' => $status,
            'duration_ms' => round($milliseconds, 3), 'observed_write_statements' => $writes,
            'effects_note' => 'Statements observed, not proof of commit; see database assertions.',
        ]);

        return $number;
    }

    public static function status(int $request, mixed $expected, int $actual, bool $passed): void
    {
        if (! $passed) {
            self::$failure = 'HTTP status mismatch on request '.$request;
        }
        self::write('status_assertion', ['request_number' => $request, 'expected_status' => is_int($expected) || in_array($expected, ['2xx', '5xx'], true) ? $expected : '[redacted]',
            'actual_status' => $actual, 'result' => $passed ? 'PASS' : 'FAIL']);
    }

    public static function database(string $assertion, string $table, mixed $expected, bool $passed, mixed $actual = null): void
    {
        self::$databaseAssertions++;
        if (! $passed) {
            self::$failure = 'Database '.$assertion.' constraint failed: '.$table;
        }
        self::write('database_assertion', ['assertion' => $assertion, 'table' => $table,
            'expected' => self::sanitize($expected), 'result' => $passed ? 'PASS' : 'FAIL',
            'actual' => $actual !== null ? self::sanitize($actual) : ($passed ? 'constraint satisfied' : 'constraint not satisfied')]);
    }

    public static function serviceOutcomes(array $expected, array $actual, bool $passed): void
    {
        self::write('service_outcome_assertion', ['kind' => 'service/concurrency',
            'expected_outcomes' => array_map(fn ($status) => is_int($status) ? $status : '[redacted]', $expected),
            'actual_outcomes' => array_map(fn ($status) => is_int($status) ? $status : '[redacted]', $actual),
            'result' => $passed ? 'PASS' : 'FAIL', 'note' => 'Worker/service outcome numbers, not HTTP responses.']);
    }

    public static function finish(string $result, int $assertions, float $milliseconds, ?string $reason, string $kind): void
    {
        self::$totals['tests']++;
        self::$totals['assertions'] += $assertions;
        self::$totals[$result]++;
        self::write('test_finished', ['kind' => self::$requests > 0 ? 'http' : $kind, 'result' => $result,
            'assertions' => $assertions, 'duration_ms' => round($milliseconds, 3), 'reason' => self::$failure ?? $reason,
            'http_requests' => self::$requests, 'database_assertions' => self::$databaseAssertions,
            'effects_note' => self::$databaseAssertions === 0 ? 'No separately instrumented database assertions; general assertion count only.' : 'See executed database assertion records.']);
        self::$context = [];
    }

    public static function summary(): void
    {
        ksort(self::$coverage);
        self::write('summary', self::$totals + [
            'duration_ms' => round((microtime(true) - self::$started) * 1000, 3),
            'endpoint_inventory' => count(self::$inventory), 'endpoints_exercised' => count(self::$coverage),
            'coverage' => self::$coverage,
            'unexercised' => array_values(array_diff(array_keys(self::$inventory), array_keys(self::$coverage))),
            'coverage_note' => 'Observed registered HTTP method/template pairs, not branch or business-rule coverage. Service results are not HTTP.',
        ]);
    }

    public static function sanitize(mixed $value, string $key = '', int $depth = 0): mixed
    {
        if ($depth > 8) {
            return '[truncated]';
        }
        $containers = ['data', 'errors', 'meta', 'links'];
        $numbers = ['point_cost', 'points_delta', 'point_balance', 'stock', 'reserved_stock', 'per_member_quota', 'count', 'total', 'current_page', 'per_page', 'unread_count'];
        $booleans = ['is_active', 'ranking_eligible', 'read', 'checkin_reminder', 'mission_reminder'];
        $enums = ['status' => ['active', 'inactive', 'pending_verification', 'approved', 'rejected', 'issued', 'fulfilled', 'cancelled', 'reversed', 'expired', 'available', 'used', 'joined', 'submitted', 'under_review', 'delivered'],
            'role' => ['member', 'operational_admin'], 'reward_type' => ['voucher', 'discount', 'gift']];
        if (is_array($value)) {
            $clean = [];
            foreach (array_slice($value, 0, 30, true) as $field => $child) {
                $safeKey = is_int($field) ? $field : (in_array($field, [...$containers, ...$numbers, ...$booleans, ...array_keys($enums)], true) ? $field : '[redacted_field]');
                $clean[$safeKey] = $safeKey === '[redacted_field]' ? '[redacted]' : self::sanitize($child, is_int($field) ? $key : $field, $depth + 1);
            }
            if (count($value) > 30) {
                $clean['[truncated]'] = true;
            }

            return $clean;
        }
        if (in_array($key, $numbers, true) && (is_int($value) || is_float($value))) {
            return $value;
        }
        if (in_array($key, $booleans, true) && is_bool($value)) {
            return $value;
        }
        if (isset($enums[$key]) && in_array($value, $enums[$key], true)) {
            return $value;
        }

        return '[redacted]';
    }

    private static function write(string $event, array $data): void
    {
        if (self::$path === null) {
            $directory = dirname(__DIR__, 2).'/storage/logs/api-testing';
            if (! is_dir($directory) && ! mkdir($directory, 0700, true) && ! is_dir($directory)) {
                throw new RuntimeException('Cannot create testing log directory.');
            }
            self::$path = $directory.'/'.gmdate('Ymd-His').'-'.getmypid().'-'.bin2hex(random_bytes(4)).'.jsonl';
        }
        $record = ['timestamp' => (new DateTimeImmutable('now', new DateTimeZone('UTC')))->format('Y-m-d\TH:i:s.u\Z'), 'event' => $event] + self::$context + $data;
        $line = json_encode($record, JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE | JSON_THROW_ON_ERROR).PHP_EOL;
        if (file_put_contents(self::$path, $line, FILE_APPEND | LOCK_EX) === false) {
            throw new RuntimeException('Cannot write testing log.');
        }
        fwrite(STDOUT, '[api-test] '.$line);
    }
}
