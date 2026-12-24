<?php

namespace App\Http\Requests\Auth;

use App\Models\AccountRegistrationSetting;
use App\Support\ApplicableLegalDocuments;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StartOauthRegistrationRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user() === null;
    }

    /** @return array<string, list<string>> */
    public function rules(): array
    {
        abort_unless(AccountRegistrationSetting::isOpen(), 404);
        $documents = app(ApplicableLegalDocuments::class)->current();
        abort_unless($documents['privacy'] !== null && $documents['terms'] !== null, 404);

        return [
            'privacy_consent' => ['accepted'],
            'terms_consent' => ['accepted'],
            'privacy_document_id' => ['required', Rule::in([$documents['privacy']->id])],
            'terms_document_id' => ['required', Rule::in([$documents['terms']->id])],
        ];
    }
}
