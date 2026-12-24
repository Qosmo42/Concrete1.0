<?php

namespace App\Http\Requests\Participant;

use App\Models\Registration;
use App\Support\RegistrationIdentityRules;
use Illuminate\Foundation\Http\FormRequest;

class UpdateRegistrationRequest extends FormRequest
{
    public function authorize(): bool
    {
        $registration = $this->route('registration');

        return $registration instanceof Registration && $this->user()->can('update', $registration);
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        /** @var Registration $registration */
        $registration = $this->route('registration');

        return RegistrationIdentityRules::forRegistration($registration);
    }
}
