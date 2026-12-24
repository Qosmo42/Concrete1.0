<?php

namespace App\Http\Requests\Participant;

use App\Enums\MemberRole;
use App\Models\RegistrationMember;
use App\Support\RegistrationMemberRules;
use Illuminate\Foundation\Http\FormRequest;

class UpdateRegistrationMemberRequest extends FormRequest
{
    public function authorize(): bool
    {
        $member = $this->route('member');

        return $member instanceof RegistrationMember && $this->user()->can('update', $member);
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        $member = $this->route('member');

        return RegistrationMemberRules::forUpdate(
            $member instanceof RegistrationMember ? $member->registration->competition : null,
            $member instanceof RegistrationMember ? $member->member_role : MemberRole::Member,
        );
    }
}
