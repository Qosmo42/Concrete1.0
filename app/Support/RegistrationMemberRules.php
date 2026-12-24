<?php

namespace App\Support;

use App\Enums\MemberRole;
use App\Models\Competition;
use Illuminate\Validation\Rule;

class RegistrationMemberRules
{
    /** @return array<string, mixed> */
    public static function forCreate(?Competition $competition, string $role): array
    {
        return ['memberRole' => ['required', Rule::in([MemberRole::Member->value, MemberRole::Substitute->value, MemberRole::Advisor->value])]]
            + self::fields($competition, MemberRole::tryFrom($role) ?? MemberRole::Member, false);
    }

    /** @return array<string, mixed> */
    public static function forUpdate(?Competition $competition, MemberRole $role): array
    {
        return self::fields($competition, $role, true);
    }

    /** @return array<string, mixed> */
    private static function fields(?Competition $competition, MemberRole $role, bool $includeLeader): array
    {
        $advisor = $role === MemberRole::Advisor;
        $student = in_array($role, $includeLeader
            ? [MemberRole::Leader, MemberRole::Member, MemberRole::Substitute]
            : [MemberRole::Member, MemberRole::Substitute], true);
        $clash = $competition?->event?->year === 2027 && $competition->slug === 'plai-clash' && ! $advisor;

        return [
            'fullName' => ['required', 'string', 'max:160'],
            'nisn' => [$student ? 'required' : 'nullable', 'string', 'max:64'],
            'nip' => [$advisor ? 'required' : 'nullable', 'string', 'max:64'],
            'schoolName' => [$student || ($advisor && $competition?->event?->slug === 'plai-collectiva-2027') ? 'required' : 'nullable', 'string', 'max:255'],
            'schoolLevel' => [$student ? 'required' : 'nullable', Rule::in($competition->eligible_school_levels ?? [])],
            'gameId' => [$clash || ($competition?->game_id_required && ! $advisor) ? 'required' : 'nullable', 'string', 'max:100', ...($clash ? ['regex:/^[0-9]+$/D'] : [])],
            'gameServerId' => [$clash || ($competition?->server_zone_id_required === true && ! $advisor) ? 'required' : 'nullable', 'string', 'max:100', ...($clash ? ['regex:/^[0-9]+$/D'] : [])],
            'gameNickname' => ['nullable', 'string', 'max:100'],
            'advisorSchoolStatus' => ['nullable', Rule::in(['negeri', 'swasta'])],
            'advisorPhone' => ['nullable', 'string', 'max:32'],
            'instrumentRoles' => [$competition?->instrument_roles_required && ! $advisor ? 'required' : 'nullable', 'array'],
            'instrumentRoles.*' => ['required', 'string', 'max:80'],
        ];
    }
}
