<?php

use App\Models\CompetitionRequirement;
use App\Services\Documents\DocumentFileInspector;
use Illuminate\Validation\ValidationException;
use Symfony\Component\Process\Process;
use Tests\Support\SyntheticPdf;

it('checks actual PDF signature, approved extension, size, and calculates SHA-256', function (): void {
    $path = tempnam(sys_get_temp_dir(), 'plai-pdf-');
    file_put_contents($path, SyntheticPdf::bytes());
    $requirement = new CompetitionRequirement([
        'maximum_file_size_kb' => 20,
        'allowed_mime_types' => ['application/pdf'],
    ]);

    $result = app(DocumentFileInspector::class)->inspectPath($path, 'proposal.pdf', $requirement);

    expect($result['mime'])->toBe('application/pdf')
        ->and($result['extension'])->toBe('pdf')
        ->and($result['sha256'])->toBe(hash_file('sha256', $path));
    unlink($path);
});

it('rejects a dangerous double extension even when the content is a valid PDF', function (): void {
    $path = tempnam(sys_get_temp_dir(), 'plai-doc-');
    file_put_contents($path, SyntheticPdf::bytes());
    $requirement = new CompetitionRequirement([
        'maximum_file_size_kb' => 20,
        'allowed_mime_types' => ['application/pdf'],
    ]);

    expect(fn () => app(DocumentFileInspector::class)->inspectPath($path, 'proposal.php.pdf', $requirement))
        ->toThrow(ValidationException::class);
    unlink($path);
});

it('rejects malformed PDFs and embedded attachments before malware scanning', function (): void {
    $requirement = new CompetitionRequirement([
        'maximum_file_size_kb' => 20,
        'allowed_mime_types' => ['application/pdf'],
    ]);
    $malformed = tempnam(sys_get_temp_dir(), 'plai-pdf-bad-');
    file_put_contents($malformed, "%PDF-1.7\nnot a valid object tree\n%%EOF\n");
    $attached = tempnam(sys_get_temp_dir(), 'plai-pdf-attachment-');
    file_put_contents($attached, SyntheticPdf::bytes(embeddedFile: 'synthetic attachment'));

    try {
        expect(fn () => app(DocumentFileInspector::class)->inspectPath($malformed, 'malformed.pdf', $requirement))
            ->toThrow(ValidationException::class)
            ->and(fn () => app(DocumentFileInspector::class)->inspectPath($attached, 'attached.pdf', $requirement))
            ->toThrow(ValidationException::class);
    } finally {
        @unlink($malformed);
        @unlink($attached);
    }
});

it('fails closed when the PDF inspection tool is unavailable', function (): void {
    $path = tempnam(sys_get_temp_dir(), 'plai-pdf-');
    file_put_contents($path, SyntheticPdf::bytes());
    $requirement = new CompetitionRequirement([
        'maximum_file_size_kb' => 20,
        'allowed_mime_types' => ['application/pdf'],
    ]);
    config(['document_uploads.pdfinfo_binary' => '/missing/pdfinfo']);

    try {
        expect(fn () => app(DocumentFileInspector::class)->inspectPath($path, 'proposal.pdf', $requirement))
            ->toThrow(ValidationException::class);
    } finally {
        @unlink($path);
    }
});

it('terminates PDF parsing at its configured timeout', function (): void {
    $path = tempnam(sys_get_temp_dir(), 'plai-pdf-');
    $parser = tempnam(sys_get_temp_dir(), 'plai-pdfinfo-');
    file_put_contents($path, SyntheticPdf::bytes());
    file_put_contents($parser, "#!/bin/sh\nsleep 3\n");
    chmod($parser, 0700);
    config([
        'document_uploads.pdfinfo_binary' => $parser,
        'document_uploads.pdf_validation_timeout_seconds' => 1,
    ]);
    $requirement = new CompetitionRequirement([
        'maximum_file_size_kb' => 20,
        'allowed_mime_types' => ['application/pdf'],
    ]);
    $started = microtime(true);

    try {
        expect(fn () => app(DocumentFileInspector::class)->inspectPath($path, 'proposal.pdf', $requirement))
            ->toThrow(ValidationException::class)
            ->and(microtime(true) - $started)->toBeLessThan(2.5);
    } finally {
        @unlink($path);
        @unlink($parser);
    }
});

it('rejects content that does not match its declared file type', function (): void {
    $path = tempnam(sys_get_temp_dir(), 'plai-doc-');
    file_put_contents($path, "<?php echo 'not a PDF';");
    $requirement = new CompetitionRequirement([
        'maximum_file_size_kb' => 20,
        'allowed_mime_types' => ['application/pdf'],
    ]);

    expect(fn () => app(DocumentFileInspector::class)->inspectPath($path, 'proposal.pdf', $requirement))
        ->toThrow(ValidationException::class);
    unlink($path);
});

it('validates the MP4 container and fails closed when the video inspector is unavailable', function (): void {
    $path = tempnam(sys_get_temp_dir(), 'plai-mp4-');
    $encode = new Process(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=16x16:d=0.1', '-c:v', 'mpeg4', '-f', 'mp4', '-y', $path]);
    $encode->run();
    if (! $encode->isSuccessful()) {
        @unlink($path);
        $this->markTestSkipped('The native FFmpeg test fixture generator is unavailable.');
    }
    $requirement = new CompetitionRequirement(['maximum_file_size_kb' => 204800, 'allowed_mime_types' => ['video/mp4']]);
    config(['document_uploads.ffprobe_binary' => 'ffprobe']);
    try {
        expect(app(DocumentFileInspector::class)->inspectPath($path, 'audisi.mp4', $requirement)['mime'])->toBe('video/mp4');
        config(['document_uploads.ffprobe_binary' => '/missing/ffprobe']);
        expect(fn () => app(DocumentFileInspector::class)->inspectPath($path, 'audisi.mp4', $requirement))->toThrow(ValidationException::class);
        config(['document_uploads.ffprobe_binary' => 'ffprobe']);
        $handle = fopen($path, 'c+');
        ftruncate($handle, 24);
        fclose($handle);
        expect(fn () => app(DocumentFileInspector::class)->inspectPath($path, 'audisi.mp4', $requirement))->toThrow(ValidationException::class);
    } finally {
        @unlink($path);
    }
});

it('rejects a video over the exact 200 MiB requirement before inspecting content', function (): void {
    $path = tempnam(sys_get_temp_dir(), 'plai-mp4-size-');
    $file = fopen($path, 'c+');
    ftruncate($file, 209715201);
    fclose($file);
    $requirement = new CompetitionRequirement(['maximum_file_size_kb' => 204800, 'allowed_mime_types' => ['video/mp4']]);
    try {
        expect(fn () => app(DocumentFileInspector::class)->inspectPath($path, 'audisi.mp4', $requirement))
            ->toThrow(ValidationException::class, 'Ukuran berkas melebihi batas persyaratan.');
    } finally {
        @unlink($path);
    }
});
