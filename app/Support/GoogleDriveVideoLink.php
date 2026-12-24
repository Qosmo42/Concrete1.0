<?php

namespace App\Support;

class GoogleDriveVideoLink
{
    public static function valid(string $value): bool
    {
        $url = parse_url($value);
        if (! is_array($url) || ($url['scheme'] ?? '') !== 'https' || ($url['host'] ?? '') !== 'drive.google.com'
            || isset($url['user']) || isset($url['pass']) || isset($url['port']) || isset($url['fragment'])) {
            return false;
        }
        $path = $url['path'] ?? '';
        if (preg_match('~^/file/d/[A-Za-z0-9_-]{10,200}/view$~D', $path) === 1) {
            return ! isset($url['query']) || preg_match('/^usp=sharing$/D', $url['query']) === 1;
        }

        return $path === '/open' && isset($url['query']) && preg_match('/^id=[A-Za-z0-9_-]{10,200}$/D', $url['query']) === 1;
    }
}
