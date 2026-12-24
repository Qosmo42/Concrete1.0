<?php

use App\Enums\DocumentSecurityStatus;
use App\Models\CompetitionRequirement;
use App\Services\Documents\ClamAvDocumentScanner;
use App\Services\Documents\DocumentFileInspector;
use Illuminate\Validation\ValidationException;
use Tests\Support\SyntheticPdf;

function liveClamAvScanner(int $timeout = 10): ClamAvDocumentScanner
{
    return new ClamAvDocumentScanner('127.0.0.1', 13310, 2, $timeout, 629145600, 172800);
}

function withTemporaryScannerFile(string $contents, Closure $callback): mixed
{
    $path = tempnam(sys_get_temp_dir(), 'plai-clamav-');
    if ($path === false) {
        throw new RuntimeException('Unable to create a synthetic scanner test file.');
    }

    try {
        file_put_contents($path, $contents);

        return $callback($path);
    } finally {
        @unlink($path);
    }
}

it('accepts a clean synthetic file only when the private scanner is healthy with recent signatures', function (): void {
    $scanner = liveClamAvScanner();

    expect($scanner->isAvailable())->toBeTrue()
        ->and(withTemporaryScannerFile('Synthetic clean PLAI test payload', fn (string $path) => $scanner->inspect($path)))
        ->toBe(DocumentSecurityStatus::Clean);
})->group('live-scanner');

it('detects the standard EICAR test pattern and returns a quarantined result', function (): void {
    $scanner = liveClamAvScanner();
    $eicar = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';

    expect(withTemporaryScannerFile($eicar, fn (string $path) => $scanner->inspect($path)))
        ->toBe(DocumentSecurityStatus::Quarantined);
})->group('live-scanner');

it('records the EICAR PDF attachment limitation and rejects attachments before scanning', function (): void {
    $scanner = liveClamAvScanner();
    $eicar = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';

    withTemporaryScannerFile(SyntheticPdf::bytes(embeddedFile: $eicar), function (string $path) use ($scanner): void {
        expect($scanner->inspect($path))->toBe(DocumentSecurityStatus::Clean);
        $requirement = new CompetitionRequirement([
            'maximum_file_size_kb' => 20,
            'allowed_mime_types' => ['application/pdf'],
        ]);
        expect(fn () => app(DocumentFileInspector::class)->inspectPath($path, 'eicar-attachment.pdf', $requirement))
            ->toThrow(ValidationException::class);
    });
})->group('live-scanner');

it('fails closed when the scanner service is unavailable', function (): void {
    $server = stream_socket_server('tcp://127.0.0.1:0', $errorCode, $errorMessage);
    expect(is_resource($server))->toBeTrue();
    $address = stream_socket_get_name($server, false);
    $port = (int) substr((string) $address, (int) strrpos((string) $address, ':') + 1);
    fclose($server);
    $scanner = new ClamAvDocumentScanner('127.0.0.1', $port, 0.2, 1, 629145600, 172800);

    expect($scanner->isAvailable())->toBeFalse()
        ->and(withTemporaryScannerFile('synthetic payload', fn (string $path) => $scanner->inspect($path)))
        ->toBe(DocumentSecurityStatus::Unavailable);
});

it('returns a failure when the scanner accepts a stream but does not answer before its timeout', function (): void {
    $server = stream_socket_server('tcp://127.0.0.1:0', $errorCode, $errorMessage);
    expect(is_resource($server))->toBeTrue();
    $address = stream_socket_get_name($server, false);
    $port = (int) substr((string) $address, (int) strrpos((string) $address, ':') + 1);
    $scanner = new ClamAvDocumentScanner('127.0.0.1', $port, 0.2, 1, 629145600, 172800);

    try {
        $status = withTemporaryScannerFile('synthetic timeout payload', fn (string $path) => $scanner->inspect($path));
    } finally {
        fclose($server);
    }

    expect($status)->toBe(DocumentSecurityStatus::Failed);
});

it('rejects a scanner signature database older than the configured maximum age', function (): void {
    $scanner = new ClamAvDocumentScanner('127.0.0.1', 13310, 2, 10, 629145600, 1);

    expect($scanner->isAvailable())->toBeFalse();
});

it('refuses files larger than the bounded streaming limit without scanning them', function (): void {
    $scanner = new ClamAvDocumentScanner('127.0.0.1', 13310, 2, 10, 16, 172800);

    withTemporaryScannerFile('this synthetic file is larger than sixteen bytes', function (string $path) use ($scanner): void {
        expect($scanner->inspect($path))->toBe(DocumentSecurityStatus::Failed);
    });
});

it('interprets scanner signature timestamps only in the configured timezone and rejects invalid or stale timestamps', function (): void {
    $check = function (string $timestamp, string $timezone): bool {
        $probe = stream_socket_server('tcp://127.0.0.1:0', $code, $message);
        $address = stream_socket_get_name($probe, false);
        $port = (int) substr((string) $address, (int) strrpos((string) $address, ':') + 1);
        fclose($probe);
        $server = <<<'PHP'
$server = stream_socket_server('tcp://127.0.0.1:'.$argv[1], $code, $message);
if (! $server) exit(1);
echo "ready\n";
for ($i = 0; $i < 2; $i++) {
    $client = stream_socket_accept($server, 5);
    if (! $client) exit(2);
    $command = fread($client, 1024);
    fwrite($client, (str_contains($command, 'PING') ? 'PONG' : 'ClamAV 1.5.5/123/'.$argv[2])."\0");
    fclose($client);
}
PHP;
        $process = proc_open([PHP_BINARY, '-r', $server, (string) $port, $timestamp], [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
        expect(is_resource($process))->toBeTrue();
        try {
            expect(trim((string) fgets($pipes[1])))->toBe('ready');

            return (new ClamAvDocumentScanner('127.0.0.1', $port, 2, 2, 1024, 172800, $timezone))->isAvailable();
        } finally {
            foreach ($pipes as $pipe) {
                fclose($pipe);
            }
            proc_close($process);
        }
    };
    $jakarta = new DateTimeZone('Asia/Jakarta');
    $recent = (new DateTimeImmutable('-1 hour', $jakarta))->format('D M j H:i:s Y');
    expect($check($recent, 'Asia/Jakarta'))->toBeTrue()
        ->and($check($recent, 'UTC'))->toBeFalse()
        ->and($check((new DateTimeImmutable('-3 days', $jakarta))->format('D M j H:i:s Y'), 'Asia/Jakarta'))->toBeFalse()
        ->and($check((new DateTimeImmutable('+1 day', $jakarta))->format('D M j H:i:s Y'), 'Asia/Jakarta'))->toBeFalse()
        ->and($check('Thu Dec 99 13:29:34 2026', 'Asia/Jakarta'))->toBeFalse()
        ->and($check($recent, 'Not/A_Timezone'))->toBeFalse();
});
