<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

#[Fillable(['user_id', 'legal_document_version_id', 'terms_version', 'content_sha256', 'accepted_at'])]
class TermsAcceptance extends Model
{
    protected function casts(): array
    {
        return ['accepted_at' => 'datetime'];
    }
}
