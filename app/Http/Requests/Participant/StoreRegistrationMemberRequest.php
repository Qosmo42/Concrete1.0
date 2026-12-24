<?php

namespace App\Http\Requests\Participant;

use App\Enums\MemberRole;
use App\Models\Registration;
use App\Support\RegistrationMemberRules;
use Illuminate\Foundation\Http\FormRequest;

class StoreRegistrationMemberRequest extends FormRequest
{
    public function authorize(): bool
    {
        $registration = $this->route('registration');

        return $registration instanceof Registration && $this->user()->can('createMember', $registration);
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        $registration = $this->route('registration');

        return RegistrationMemberRules::forCreate(
            $registration instanceof Registration ? $registration->competition : null,
            (string) $this->input('memberRole', MemberRole::Member->value),
        );
    }
}
