<?php
declare(strict_types=1);

/**
 * Proxy server-side untuk generate soal latihan Hangul dengan AI.
 * Membaca konfigurasi dari ../.env sehingga secret key tidak pernah dikirim ke browser.
 *
 * GET  api/generate.php?action=status  -> status konfigurasi (tanpa secret)
 * POST api/generate.php                -> body JSON { "mode": "syllable|word|mixed", "count": 10 }
 */

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

/** Baca file .env sederhana (KEY=VALUE). */
function loadEnv(string $path): array
{
    $env = [];
    if (!is_file($path) || !is_readable($path)) {
        return $env;
    }
    $lines = file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    if ($lines === false) {
        return $env;
    }
    $first = true;
    foreach ($lines as $line) {
        // Buang UTF-8 BOM bila file disimpan oleh editor Windows
        if ($first) {
            $line = preg_replace('/^\xEF\xBB\xBF/', '', $line) ?? $line;
            $first = false;
        }
        $line = trim($line);
        if ($line === '' || str_starts_with($line, '#')) {
            continue;
        }
        $pos = strpos($line, '=');
        if ($pos === false) {
            continue;
        }
        $key = trim(substr($line, 0, $pos));
        $val = trim(substr($line, $pos + 1));
        if (strlen($val) >= 2) {
            $first = $val[0];
            $last = $val[strlen($val) - 1];
            if (($first === '"' && $last === '"') || ($first === "'" && $last === "'")) {
                $val = substr($val, 1, -1);
            }
        }
        if ($key !== '') {
            $env[$key] = $val;
        }
    }
    return $env;
}

/** Kirim respons JSON lalu stop. */
function respond(int $status, array $payload): never
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function isConfigured(array $env): bool
{
    $url = trim($env['AI_API_URL'] ?? '');
    $key = trim($env['AI_API_KEY'] ?? '');
    $model = trim($env['AI_MODEL'] ?? '');
    if ($url === '' || $key === '' || $model === '') {
        return false;
    }
    // Anggap placeholder dari .env.example belum dikonfigurasi
    foreach (['isi-secret-key-anda', 'your-api-key', 'your_api_key', 'sk-xxx'] as $placeholder) {
        if (strcasecmp($key, $placeholder) === 0) {
            return false;
        }
    }
    return true;
}

/** Ambil objek JSON dari teks respons AI (toleran terhadap code fence / teks pembuka). */
function extractJson(string $text): ?array
{
    $text = trim($text);
    $text = preg_replace('/^```(?:json)?\s*/i', '', $text) ?? $text;
    $text = preg_replace('/\s*```$/', '', $text) ?? $text;

    $decoded = json_decode($text, true);
    if (is_array($decoded)) {
        return $decoded;
    }

    $start = strpos($text, '{');
    $end = strrpos($text, '}');
    if ($start === false || $end === false || $end <= $start) {
        return null;
    }
    $decoded = json_decode(substr($text, $start, $end - $start + 1), true);
    return is_array($decoded) ? $decoded : null;
}

/** Validasi dan normalisasi daftar soal dari AI. */
function normalizeQuestions(array $decoded, int $max): array
{
    $list = $decoded['questions'] ?? null;
    if (!is_array($list)) {
        return [];
    }

    $out = [];
    foreach ($list as $q) {
        if (!is_array($q)) {
            continue;
        }
        $hangul = trim((string) ($q['hangul'] ?? ''));
        $prompt = trim((string) ($q['prompt'] ?? ''));
        $optionsRaw = $q['options'] ?? null;
        $answer = trim((string) ($q['answer'] ?? ''));
        $explanation = trim((string) ($q['explanation'] ?? ''));

        if ($hangul === '' || !is_array($optionsRaw)) {
            continue;
        }

        $options = [];
        foreach ($optionsRaw as $opt) {
            if (!is_string($opt)) {
                continue;
            }
            $opt = trim($opt);
            if ($opt === '' || in_array($opt, $options, true)) {
                continue;
            }
            $options[] = $opt;
        }

        // Maksimal 4 pilihan; pastikan jawaban benar tetap ada.
        if (count($options) > 4) {
            $others = array_values(array_filter($options, static fn (string $o): bool => $o !== $answer));
            $options = array_slice(array_merge([$answer], $others), 0, 4);
        }

        if (count($options) < 2) {
            continue;
        }
        if ($answer === '' || !in_array($answer, $options, true)) {
            continue;
        }

        $out[] = [
            'hangul' => $hangul,
            'prompt' => $prompt !== '' ? $prompt : 'Apa bacaan / arti dari teks berikut?',
            'options' => array_values($options),
            'answer' => $answer,
            'explanation' => $explanation,
        ];

        if (count($out) >= $max) {
            break;
        }
    }

    return $out;
}

$env = loadEnv(__DIR__ . '/../.env');
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$action = $_GET['action'] ?? '';
$configured = isConfigured($env);

if ($method === 'GET' && $action === 'status') {
    respond(200, [
        'ok' => true,
        'configured' => $configured,
        'model' => $configured ? trim($env['AI_MODEL'] ?? '') : null,
    ]);
}

if ($method !== 'POST') {
    respond(405, [
        'ok' => false,
        'error' => 'Method tidak didukung. Gunakan GET ?action=status atau POST untuk membuat soal.',
    ]);
}

if (!$configured) {
    respond(503, [
        'ok' => false,
        'error' => 'AI belum dikonfigurasi. Isi AI_API_URL, AI_API_KEY, dan AI_MODEL di file .env.',
    ]);
}

$raw = file_get_contents('php://input');
$input = json_decode($raw !== false && $raw !== '' ? $raw : '{}', true);
if (!is_array($input)) {
    respond(400, ['ok' => false, 'error' => 'Body request harus berupa JSON yang valid.']);
}

$mode = (string) ($input['mode'] ?? 'mixed');
if (!in_array($mode, ['syllable', 'word', 'mixed'], true)) {
    respond(400, ['ok' => false, 'error' => 'Mode tidak valid. Gunakan syllable, word, atau mixed.']);
}

$count = isset($input['count']) ? (int) $input['count'] : 10;
$count = max(1, min(20, $count));

$modeRule = match ($mode) {
    'syllable' => 'Semua soal menampilkan satu suku kata Hangul (contoh: 가, 녀, 뚜) dan menanyakan cara bacanya (romanisasi).',
    'word' => 'Semua soal menampilkan satu kata Hangul umum (contoh: 학교, 사랑) dan menanyakan artinya dalam bahasa Indonesia.',
    default => 'Campur soal suku kata (tanya romanisasi) dan soal kata umum (tanya arti dalam bahasa Indonesia).',
};

$userPrompt = <<<PROMPT
Buat {$count} soal pilihan ganda latihan membaca Hangul untuk pelajar Indonesia.

Aturan:
- {$modeRule}
- Setiap soal punya 4 pilihan jawaban unik berupa string, tepat 1 jawaban benar, dan penjelasan singkat dalam bahasa Indonesia.
- Gunakan romanisasi Revised Romanization untuk jawaban romanisasi.
- Tampilkan teks Hangul tanpa romanisasi pada field "hangul".
- Field "prompt" berisi instruksi singkat dalam bahasa Indonesia, misalnya "Bagaimana cara membaca suku kata ini?" atau "Apa arti kata ini?".
- Acak posisi jawaban benar. Jangan mengulang soal yang sama.

Balas HANYA dengan JSON valid berikut (tanpa teks lain):
{"questions":[{"hangul":"...","prompt":"...","options":["...","...","...","..."],"answer":"...","explanation":"..."}]}

Nilai "answer" harus sama persis dengan salah satu string di "options".
PROMPT;

$payload = [
    'model' => trim($env['AI_MODEL']),
    'messages' => [
        [
            'role' => 'system',
            'content' => 'Kamu adalah guru bahasa Korea untuk pelajar Indonesia. Selalu membalas HANYA dengan JSON valid tanpa markdown.',
        ],
        ['role' => 'user', 'content' => $userPrompt],
    ],
    'temperature' => 0.8,
];

$ch = curl_init(trim($env['AI_API_URL']));
if ($ch === false) {
    respond(500, ['ok' => false, 'error' => 'Tidak bisa menginisialisasi koneksi ke API AI.']);
}

curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => [
        'Content-Type: application/json',
        'Authorization: Bearer ' . trim($env['AI_API_KEY']),
    ],
    CURLOPT_POSTFIELDS => json_encode($payload, JSON_UNESCAPED_UNICODE),
    CURLOPT_CONNECTTIMEOUT => 15,
    CURLOPT_TIMEOUT => 60,
]);

$body = curl_exec($ch);
$httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
$curlError = curl_error($ch);
curl_close($ch);

if ($body === false) {
    respond(502, ['ok' => false, 'error' => 'Gagal menghubungi API AI: ' . $curlError]);
}

if ($httpCode < 200 || $httpCode >= 300) {
    $decodedError = json_decode((string) $body, true);
    $message = '';
    if (is_array($decodedError)) {
        $err = $decodedError['error'] ?? null;
        if (is_array($err) && isset($err['message'])) {
            $message = (string) $err['message'];
        } elseif (isset($decodedError['message'])) {
            $message = (string) $decodedError['message'];
        }
    }
    respond(502, [
        'ok' => false,
        'error' => 'API AI mengembalikan status ' . $httpCode . ($message !== '' ? ': ' . $message : '.'),
    ]);
}

$data = json_decode((string) $body, true);
$content = is_array($data) ? ($data['choices'][0]['message']['content'] ?? '') : '';
if (!is_string($content) || trim($content) === '') {
    respond(502, ['ok' => false, 'error' => 'Respons API AI tidak berisi soal.']);
}

$decoded = extractJson($content);
if ($decoded === null) {
    respond(502, ['ok' => false, 'error' => 'Respons API AI bukan JSON yang valid.']);
}

$questions = normalizeQuestions($decoded, $count);
if (count($questions) === 0) {
    respond(502, ['ok' => false, 'error' => 'Soal dari API AI tidak valid atau kosong. Coba lagi.']);
}

respond(200, [
    'ok' => true,
    'model' => trim($env['AI_MODEL']),
    'questions' => $questions,
]);


