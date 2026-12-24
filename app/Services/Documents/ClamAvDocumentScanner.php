<?php

namespace App\Services\Documents;

use App\Enums\DocumentSecurityStatus;
use Throwable;

class ClamAvDocumentScanner implements DocumentScanner
{
    public function __construct(
        private readonly string $host,
        private readonly int $port,
        private readonly float $connectTimeoutSeconds,
        private readonly int $scanTimeoutSeconds,
        private readonly int $maximumStreamBytes,
        private readonly int $maximumSignatureAgeSeconds,
        private readonly string $signatureTimeZone = 'UTC',
    ) {}

    public function isAvailable(): bool
    {
        try {
            if ($this->commandResponse('PING') !== 'PONG') {
                return false;
            }

            $version = $this->commandResponse('VERSION');
            if (preg_match('/ClamAV\s+[^\/\s]+\/(\d+)\/([A-Za-z]{3}\s+[A-Za-z]{3}\s+\d+\s+\d{2}:\d{2}:\d{2}\s+\d{4})/i', $version, $matches) !== 1
                || (int) $matches[1] < 1) {
                return false;
            }

            $timestamp = preg_replace('/\s+/', ' ', $matches[2]) ?: $matches[2];
            $updatedAt = \DateTimeImmutable::createFromFormat(
                'D M j H:i:s Y',
                $timestamp,
                new \DateTimeZone($this->signatureTimeZone),
            );

            return $updatedAt !== false
                && $updatedAt->format('D M j H:i:s Y') === $timestamp
                && $updatedAt <= new \DateTimeImmutable('now', new \DateTimeZone('UTC'))
                && (new \DateTimeImmutable('now', new \DateTimeZone('UTC')))->getTimestamp() - $updatedAt->getTimestamp() <= $this->maximumSignatureAgeSeconds;
        } catch (Throwable) {
            return false;
        }
    }

    public function inspect(string $absolutePath): DocumentSecurityStatus
    {
        if (! is_file($absolutePath) || ! is_readable($absolutePath)) {
            return DocumentSecurityStatus::Failed;
        }

        $size = filesize($absolutePath);
        if (! is_int($size) || $size < 1 || $size > $this->maximumStreamBytes) {
            return DocumentSecurityStatus::Failed;
        }

        $input = @fopen($absolutePath, 'rb');
        if ($input === false) {
            return DocumentSecurityStatus::Failed;
        }

        $socket = $this->connect($this->connectTimeoutSeconds);
        if (! is_resource($socket)) {
            fclose($input);

            return DocumentSecurityStatus::Unavailable;
        }

        try {
            stream_set_timeout($socket, $this->scanTimeoutSeconds);
            $this->writeAll($socket, "zINSTREAM\0");

            while (! feof($input)) {
                $buffer = fread($input, 65536);
                if ($buffer === false) {
                    return DocumentSecurityStatus::Failed;
                }
                if ($buffer === '') {
                    if (feof($input)) {
                        break;
                    }

                    return DocumentSecurityStatus::Failed;
                }

                $this->writeAll($socket, pack('N', strlen($buffer)).$buffer);
            }

            $this->writeAll($socket, pack('N', 0));
            $response = $this->readResponse($socket);

            if (preg_match('/:\s+.+\s+FOUND$/i', $response) === 1) {
                return DocumentSecurityStatus::Quarantined;
            }
            if (preg_match('/:\s+OK$/i', $response) === 1) {
                return DocumentSecurityStatus::Clean;
            }

            return DocumentSecurityStatus::Failed;
        } catch (Throwable) {
            return DocumentSecurityStatus::Failed;
        } finally {
            fclose($input);
            fclose($socket);
        }
    }

    /** @return resource|false */
    private function connect(float $timeoutSeconds)
    {
        $errorCode = 0;
        $errorMessage = '';
        $socket = @stream_socket_client(
            sprintf('tcp://%s:%d', $this->host, $this->port),
            $errorCode,
            $errorMessage,
            $timeoutSeconds,
            STREAM_CLIENT_CONNECT,
        );

        return $socket;
    }

    private function commandResponse(string $command): string
    {
        $socket = $this->connect($this->connectTimeoutSeconds);
        if (! is_resource($socket)) {
            throw new \RuntimeException('ClamAV is unavailable.');
        }

        try {
            stream_set_timeout($socket, (int) ceil($this->connectTimeoutSeconds));
            $this->writeAll($socket, 'z'.$command."\0");

            return $this->readResponse($socket);
        } finally {
            fclose($socket);
        }
    }

    /** @param resource $socket */
    private function writeAll($socket, string $data): void
    {
        $offset = 0;
        $length = strlen($data);
        while ($offset < $length) {
            $written = fwrite($socket, substr($data, $offset));
            if ($written === false || $written === 0) {
                throw new \RuntimeException('ClamAV socket write failed.');
            }
            $offset += $written;
        }
    }

    /** @param resource $socket */
    private function readResponse($socket): string
    {
        $response = '';
        while (! str_contains($response, "\0") && ! str_contains($response, "\n")) {
            $part = fread($socket, 1024);
            if ($part === false || ($part === '' && feof($socket))) {
                throw new \RuntimeException('ClamAV socket closed before a response.');
            }
            if ($part === '' && stream_get_meta_data($socket)['timed_out']) {
                throw new \RuntimeException('ClamAV response timed out.');
            }
            $response .= $part;
            if (strlen($response) > 4096) {
                throw new \RuntimeException('ClamAV response exceeded the limit.');
            }
        }

        return trim($response, "\0\r\n ");
    }
}
