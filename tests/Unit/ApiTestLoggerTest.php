<?php

namespace Tests\Unit;

use PHPUnit\Framework\TestCase;
use Symfony\Component\Process\Process;
use Tests\Support\ApiTestLog;

final class ApiTestLoggerTest extends TestCase
{
    public function test_deny_by_default_redaction_including_nested_health_and_secrets(): void
    {
        $secret = 'SYNTHETIC_SECRET_LOGGER';
        $raw = [
            'password' => $secret, 'token' => $secret, 'cookie' => $secret, 'code' => $secret,
            'email' => $secret, 'weight_kg' => 72.5, 'photo' => $secret, 'message' => $secret,
            'health' => ['point_cost' => 72.5], 'data' => ['id' => $secret, 'status' => 'approved', 'point_cost' => 100],
            'errors' => ['password' => [$secret]], 'status' => $secret, 'stock' => $secret,
        ];
        $clean = ApiTestLog::sanitize($raw);
        $encoded = json_encode($clean);
        $this->assertStringNotContainsString($secret, $encoded);
        $this->assertStringNotContainsString('72.5', $encoded);
        $this->assertSame('approved', $clean['data']['status']);
        $this->assertSame(100, $clean['data']['point_cost']);
        $this->assertSame('[redacted]', $clean['stock']);
        $this->assertSame('[redacted]', ApiTestLog::sanitize(new \stdClass));
    }

    public function test_payload_size_and_depth_are_bounded(): void
    {
        $this->assertTrue(ApiTestLog::sanitize(array_fill(0, 100, ['status' => 'approved']))['[truncated]']);
        $nested = ['data' => []];
        for ($depth = 0; $depth < 20; $depth++) {
            $nested = ['data' => $nested];
        }
        $this->assertStringContainsString('[truncated]', json_encode(ApiTestLog::sanitize($nested)));
    }

    public function test_real_runner_outcomes_status_database_assertions_and_secret_redaction(): void
    {
        $directory = dirname(__DIR__, 2).'/storage/logs/api-testing';
        $before = glob($directory.'/*.jsonl');
        $process = new Process([PHP_BINARY, 'vendor/phpunit/phpunit/phpunit', '--configuration', 'phpunit.xml',
            '--no-output', 'tests/Fixtures/ApiLoggerFixture.php'], dirname(__DIR__, 2), ['PAO_DISABLE' => 'true']);
        $process->setTimeout(45);
        $process->run();
        $this->assertSame(1, $process->getExitCode());
        $output = $process->getOutput().$process->getErrorOutput();
        $this->assertStringNotContainsString('SYNTHETIC_SECRET_LOGGER', $output);
        $records = [];
        foreach (explode("\n", $output) as $line) {
            if (str_starts_with($line, '[api-test] ')) {
                $records[] = json_decode(substr($line, 11), true, flags: JSON_THROW_ON_ERROR);
            }
        }
        $this->assertNotEmpty($records);
        $finished = array_values(array_filter($records, fn ($record) => $record['event'] === 'test_finished'));
        $this->assertSame(['PASS', 'FAIL', 'FAIL', 'SKIP', 'PASS', 'PASS', 'PASS', 'PASS'], array_column($finished, 'result'));
        $summary = array_values(array_filter($records, fn ($record) => $record['event'] === 'summary'))[0];
        $this->assertSame(8, $summary['tests']);
        $this->assertSame(2, $summary['FAIL']);
        $this->assertSame(1, $summary['SKIP']);
        $this->assertSame(2, $summary['endpoints_exercised']);
        $statuses = array_values(array_filter($records, fn ($record) => $record['event'] === 'status_assertion'));
        $this->assertSame(201, $statuses[1]['expected_status']);
        $this->assertSame(422, $statuses[1]['actual_status']);
        $this->assertSame('FAIL', $statuses[1]['result']);
        $database = array_values(array_filter($records, fn ($record) => $record['event'] === 'database_assertion'));
        $this->assertSame(['FAIL', 'PASS'], array_column($database, 'result'));
        $this->assertGreaterThan(0, $summary['assertions']);
        $this->assertGreaterThan(0, $summary['duration_ms']);
        $this->assertSame('guest', array_values(array_filter($records, fn ($record) => $record['event'] === 'http'))[0]['role']);
        $http = array_values(array_filter($records, fn ($record) => $record['event'] === 'http'));
        $this->assertNull($http[2]['expected_status']);
        $this->assertSame('/[unmatched]', $http[3]['uri']);
        $this->assertNull($http[4]['actual_status']);
        $this->assertSame(['points_delta' => 7], $database[1]['actual']);
        $newLogs = array_values(array_diff(glob($directory.'/*.jsonl'), $before));
        $this->assertCount(1, $newLogs);
        $saved = file_get_contents($newLogs[0]);
        $this->assertStringNotContainsString('SYNTHETIC_SECRET_LOGGER', $saved);
        $savedRecords = array_map(fn ($line) => json_decode($line, true, flags: JSON_THROW_ON_ERROR), file($newLogs[0], FILE_IGNORE_NEW_LINES));
        $this->assertSame($records, $savedRecords);
    }

    public function test_empty_selection_fails_with_a_realistic_duration(): void
    {
        $process = new Process([PHP_BINARY, 'vendor/phpunit/phpunit/phpunit', '--configuration', 'phpunit.xml',
            '--no-output', '--fail-on-empty-test-suite', '--filter', 'NoSuchHaiModule'], dirname(__DIR__, 2), ['PAO_DISABLE' => 'true']);
        $process->setTimeout(30);
        $process->run();
        $this->assertNotSame(0, $process->getExitCode());
        $record = json_decode(substr(trim($process->getOutput()), 11), true, flags: JSON_THROW_ON_ERROR);
        $this->assertSame('summary', $record['event']);
        $this->assertSame(0, $record['tests']);
        $this->assertGreaterThanOrEqual(0, $record['duration_ms']);
        $this->assertLessThan(30000, $record['duration_ms']);
    }
}
