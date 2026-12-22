<?php

namespace App\Support;

use App\Models\User;
use Illuminate\Support\Facades\DB;

class MemberConsent
{
    public static function policy(string $type): array
    {
        $policy = config("hai.policies.{$type}");

        abort_unless(filled($policy['version'] ?? null) && filled($policy['url'] ?? null), 503, 'This policy is unavailable.');

        return $policy + ['document' => config("consent_documents.{$type}")];
    }

    public static function accepted(User $user, string $type, string $version): bool
    {
        return DB::table('user_consents')
            ->where('user_id', $user->id)
            ->where('consent_type', $type)
            ->where('policy_version', $version)
            ->whereNull('withdrawn_at')
            ->exists();
    }
}
