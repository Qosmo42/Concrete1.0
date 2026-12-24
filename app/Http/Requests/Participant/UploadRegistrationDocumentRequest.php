<?php

namespace App\Http\Requests\Participant;

use App\Models\Registration;
use App\Models\RegistrationDocument;
use Illuminate\Foundation\Http\FormRequest;

class UploadRegistrationDocumentRequest extends FormRequest
{
    public function authorize(): bool
    {
        $registration = $this->route('registration');

        return $registration instanceof Registration
            && $this->user()->can('update', $registration)
            && $this->user()->can('create', RegistrationDocument::class);
    }

    /** @return array<string, array<mixed>|string> */
    public function rules(): array
    {
        return [
            'requirementId' => ['required', 'integer', 'min:1'],
            'memberId' => ['nullable', 'integer', 'min:1'],
            'file' => ['required', 'file', 'max:'.(int) config('document_uploads.ordinary_upload_max_kb', 1536)],
        ];
    }
}
