<?php

namespace App\Support;

use Illuminate\Support\Str;

final class LegalDocument
{
    /** @return array{introHtml: string, sections: list<array{id: string, number: string, title: string, html: string}>, version: string, effectiveDate: string, approved: bool, sha256: string} */
    public function present(string $type, ?string $approvedText, ?string $approvedVersion, ?string $approvedEffectiveDate, bool $approved): array
    {
        $draftPath = match ($type) {
            'privacy' => resource_path('legal/privacy-policy-v1.0.md'),
            'terms' => resource_path('legal/terms-of-service-v1.0.md'),
            default => throw new \InvalidArgumentException('Unknown legal document type.'),
        };
        $text = $approved && $approvedText !== null && filled($approvedVersion) && filled($approvedEffectiveDate)
            ? $approvedText
            : (string) file_get_contents($draftPath);
        $isApproved = $approved && $approvedText !== null && filled($approvedVersion) && filled($approvedEffectiveDate);

        preg_match_all('/^### (\d+)\. ([^\r\n]+)$/m', $text, $matches, PREG_OFFSET_CAPTURE);
        $firstOffset = $matches[0][0][1] ?? strlen($text);
        $sections = [];
        foreach ($matches[0] as $index => $heading) {
            $bodyStart = $heading[1] + strlen($heading[0]);
            $bodyEnd = $matches[0][$index + 1][1] ?? strlen($text);
            $number = $matches[1][$index][0];
            $sections[] = [
                'id' => 'bagian-'.$number,
                'number' => $number,
                'title' => $matches[2][$index][0],
                'html' => $this->safeMarkdown(substr($text, $bodyStart, $bodyEnd - $bodyStart)),
            ];
        }

        return [
            'introHtml' => $this->safeMarkdown(substr($text, 0, $firstOffset)),
            'sections' => $sections,
            'version' => $isApproved ? (string) $approvedVersion : '1.0',
            'effectiveDate' => $isApproved ? (string) $approvedEffectiveDate : 'Setelah disahkan oleh penyelenggara',
            'approved' => $isApproved,
            'sha256' => hash('sha256', $text),
        ];
    }

    private function safeMarkdown(string $text): string
    {
        return Str::markdown($text, ['html_input' => 'strip', 'allow_unsafe_links' => false]);
    }
}
