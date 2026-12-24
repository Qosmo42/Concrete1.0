<?php

namespace App\Filament\Participant\Pages;

use App\Enums\UserRole;
use App\Models\OauthIdentity;
use App\Models\ParticipantConsent;
use App\Models\TermsAcceptance;
use App\Models\User;
use BackedEnum;
use Filament\Pages\Page;
use Filament\Support\Components\Attributes\Unexposed;
use Filament\Support\Icons\Heroicon;
use UnitEnum;

class AccountSettings extends Page
{
    protected static ?string $slug = 'account-settings';

    protected static ?string $title = 'Pengaturan Akun';

    protected static ?string $navigationLabel = 'Pengaturan Akun';

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedCog6Tooth;

    protected static string|UnitEnum|null $navigationGroup = 'AKUN SAYA';

    protected static ?int $navigationSort = 2;

    protected string $view = 'filament.participant.pages.account-settings';

    public static function canAccess(): bool
    {
        return auth()->user()?->hasRole(UserRole::Participant) === true;
    }

    #[Unexposed]
    public function googleLinkAvailable(): bool
    {
        return filled(config('services.google.client_id'))
            && filled(config('services.google.client_secret'))
            && config('services.google.redirect') === route('oauth.callback', ['provider' => 'google']);
    }

    #[Unexposed]
    public function googleLinked(): bool
    {
        return OauthIdentity::query()->where('user_id', $this->user()->id)->where('provider', 'google')->exists();
    }

    #[Unexposed]
    public function privacyAcceptance(): ?ParticipantConsent
    {
        return ParticipantConsent::query()->where('user_id', $this->user()->id)->latest('accepted_at')->first();
    }

    #[Unexposed]
    public function termsAcceptance(): ?TermsAcceptance
    {
        return TermsAcceptance::query()->where('user_id', $this->user()->id)->latest('accepted_at')->first();
    }

    #[Unexposed]
    private function user(): User
    {
        $user = auth()->user();
        abort_unless($user instanceof User && $user->hasRole(UserRole::Participant), 403);

        return $user;
    }
}
