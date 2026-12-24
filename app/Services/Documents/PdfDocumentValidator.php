<?php

namespace App\Services\Documents;

use Illuminate\Validation\ValidationException;

class PdfDocumentValidator
{
    public function validate(string $path): void
    {
        $pdfInfo = $this->run(config('document_uploads.pdfinfo_binary'), ['-upw', '', $path]);
        if ($pdfInfo === null
            || $pdfInfo['exit_code'] !== 0
            || preg_match('/^Pages:\s+\d+\s*$/m', $pdfInfo['stdout']) !== 1
            || preg_match('/^Encrypted:\s+no\s*$/mi', $pdfInfo['stdout']) !== 1) {
            throw ValidationException::withMessages(['file' => 'PDF rusak, terenkripsi, atau tidak dapat diperiksa.']);
        }

        $attachments = $this->run(config('document_uploads.pdfdetach_binary'), ['-list', $path]);
        if ($attachments === null
            || $attachments['exit_code'] !== 0
            || preg_match('/^0 embedded files\s*$/mi', trim($attachments['stdout'])) !== 1) {
            throw ValidationException::withMessages(['file' => 'PDF dengan lampiran tidak didukung. Hapus lampiran lalu unggah kembali.']);
        }
    }

    /** @param list<string> $arguments
     * @return array{exit_code: int, stdout: string}|null
     */
    private function run(mixed $binary, array $arguments): ?array
    {
        if (! is_string($binary) || $binary === '' || ! function_exists('proc_open')) {
            return null;
        }

        $descriptors = [
            0 => ['pipe', 'r'],
            1 => ['pipe', 'w'],
            2 => ['pipe', 'w'],
        ];
        $process = @proc_open(
            [$binary, ...$arguments],
            $descriptors,
            $pipes,
            null,
            ['LC_ALL' => 'C'],
        );
        if (! is_resource($process)) {
            return null;
        }

        fclose($pipes[0]);
        stream_set_blocking($pipes[1], false);
        stream_set_blocking($pipes[2], false);
        $stdout = '';
        $stderr = '';
        $exitCode = null;
        $deadline = microtime(true) + (int) config('document_uploads.pdf_validation_timeout_seconds', 5);

        do {
            $stdout .= stream_get_contents($pipes[1]) ?: '';
            $stderr .= stream_get_contents($pipes[2]) ?: '';
            if (strlen($stdout) + strlen($stderr) > 65536) {
                proc_terminate($process);
                break;
            }

            $status = proc_get_status($process);
            if (! $status['running']) {
                $exitCode = $status['exitcode'];
                break;
            }
            if (microtime(true) >= $deadline) {
                proc_terminate($process);
                break;
            }
            usleep(10000);
        } while (true);

        $stdout .= stream_get_contents($pipes[1]) ?: '';
        $stderr .= stream_get_contents($pipes[2]) ?: '';
        fclose($pipes[1]);
        fclose($pipes[2]);
        $closedCode = proc_close($process);

        if ($exitCode === null || $exitCode < 0) {
            $exitCode = $closedCode;
        }

        return $exitCode >= 0 && strlen($stdout) + strlen($stderr) <= 65536
            ? ['exit_code' => $exitCode, 'stdout' => $stdout]
            : null;
    }
}
