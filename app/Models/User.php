<?php

namespace App\Models;

// use Illuminate\Contracts\Auth\MustVerifyEmail;
use App\Notifications\ResetPasswordNotification;
use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

#[Fillable(['name', 'email', 'password', 'gender'])]
#[Hidden(['id', 'password', 'remember_token'])]
class User extends Authenticatable
{
    public const MEMBER = 'member';

    public const OPERATIONAL_ADMIN = 'operational_admin';

    /** @use HasFactory<UserFactory> */
    use HasFactory, Notifiable;

    public function programMemberships(): HasMany
    {
        return $this->hasMany(ProgramMember::class);
    }

    public function accessibleMembership(string $publicId): ProgramMember
    {
        return $this->programMemberships()->accessible()->with('program')->where('public_id', $publicId)->firstOrFail();
    }

    public static function normalizeEmail(string $email): string
    {
        return Str::lower(trim($email));
    }

    #[Scope]
    protected function whereEmailIgnoringCase(Builder $query, string $email): Builder
    {
        return $query->whereRaw('LOWER(email) = ?', [self::normalizeEmail($email)]);
    }

    public static function loginIdForEmail(string $email): ?int
    {
        $email = trim($email);
        $exact = self::query()->where('email', $email)->first(['id', 'email']);
        if ($exact?->email === $email) {
            return $exact->id;
        }

        $matches = self::query()->whereEmailIgnoringCase($email)->limit(2)->get(['id', 'email']);
        $match = $matches->first();

        return $matches->count() === 1 && self::normalizeEmail($match->email) === self::normalizeEmail($email)
            ? $match->id
            : null;
    }

    // The default notification links to a named Blade route; this app is an API-only SPA.
    public function sendPasswordResetNotification($token): void
    {
        $this->notify(new ResetPasswordNotification($token));
    }

    public function canAccessHai(): bool
    {
        if ($this->status !== 'active' || $this->deactivated_at !== null) {
            return false;
        }

        return match ($this->role) {
            self::OPERATIONAL_ADMIN => true,
            self::MEMBER => $this->programMemberships()->accessible()->exists()
                || DB::table('kol_registrations')->where('user_id', $this->id)->exists(),
            default => false,
        };
    }

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
        ];
    }
}
