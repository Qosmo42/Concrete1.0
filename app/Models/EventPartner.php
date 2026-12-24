<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

#[Fillable(['name', 'partnership_category_id', 'website_url', 'description', 'logo_path', 'display_order', 'is_published'])]
class EventPartner extends Model
{
    protected $hidden = ['logo_path'];

    protected function casts(): array
    {
        return ['is_published' => 'boolean'];
    }

    /** @return BelongsTo<PartnershipCategory, $this> */
    public function partnershipCategory(): BelongsTo
    {
        return $this->belongsTo(PartnershipCategory::class);
    }

    public function logoResponse(): StreamedResponse
    {
        $disk = Storage::disk('partner-logos');
        abort_unless(preg_match('/^[a-f0-9-]{36}\.(png|jpg|webp)$/D', $this->logo_path, $matches) && $disk->exists($this->logo_path), 404);

        return $disk->response($this->logo_path, null, [
            'Content-Type' => $matches[1] === 'jpg' ? 'image/jpeg' : 'image/'.$matches[1],
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
