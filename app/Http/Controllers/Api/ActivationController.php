<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ProgramMember;
use App\Models\User;
use App\Support\AccountActivation;
use App\Support\AutomaticMissionAssignment;
use App\Support\AuditLog;
use App\Support\MemberConsent;
use App\Support\PasswordPolicy;
use App\Support\PointRules;
use App\Support\PrivateMedia;
use App\Support\PublicId;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;

class ActivationController extends Controller
{
    public function invite(Request $request, string $programMember)
    {
        $data = $request->validate(['reason' => ['required', 'string', 'max:1000']]);
        $member = ProgramMember::query()->forKol()->where('public_id', $programMember)->firstOrFail();

        return response()->json(['data' => AccountActivation::invite($member, $request->user()->id, $data['reason'])], 201);
    }

    public function revoke(Request $request, string $programMember)
    {
        $data = $request->validate(['reason' => ['required', 'string', 'max:1000']]);
        DB::transaction(function () use ($request, $programMember, $data): void {
            $member = ProgramMember::query()->forKol()->where('public_id', $programMember)->lockForUpdate()->firstOrFail();
            $user = User::query()->whereKey($member->user_id)->lockForUpdate()->firstOrFail();
            AccountActivation::revoke($user->id);
            AuditLog::record($request->user()->id, 'account.invitations_revoked', 'user', $user->id, $data['reason'], [], []);
        }, 3);

        return response()->noContent();
    }

    public function start(Request $request)
    {
        $data = $request->validate(['invitation_token' => ['required', 'string', 'regex:/\A[a-f0-9]{64}\z/']]);
        $grant = AccountActivation::grant($data['invitation_token']);
        abort_unless($grant, 403);
        Auth::guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();
        $request->session()->put('account_grant', $grant);

        return response()->json(['data' => ['purpose' => 'activation', 'expires_in' => $grant['expires'] - now()->timestamp]]);
    }

    public function policies(Request $request)
    {
        $this->grant($request);

        return response()->json(['data' => collect(config('hai.policies'))->filter(fn ($p) => filled($p['version']) && filled($p['url']))]);
    }

    public function agreements(Request $request)
    {
        $grant = $this->grant($request);

        return response()->json(['data' => DB::table('agreements')->where('program_member_id', $grant['membership_id'])
            ->whereIn('status', ['pending', 'accepted'])->get(['public_id as id', 'document_version', 'status', 'sha256'])]);
    }

    public function agreementDownload(Request $request, string $agreement)
    {
        $grant = $this->grant($request);
        $key = DB::table('agreements')->where('program_member_id', $grant['membership_id'])->where('public_id', $agreement)
            ->whereIn('status', ['pending', 'accepted'])->value('private_file_key');
        abort_unless($key, 404);

        return PrivateMedia::download($key);
    }

    public function complete(Request $request)
    {
        $grant = $this->grant($request);
        $data = $request->validate(['password' => PasswordPolicy::rules(),
            'password_confirmation' => ['bail', 'required', 'string', 'same:password'],
            'name' => ['required', 'string', 'max:255'],
            'display_name' => ['sometimes', 'nullable', 'string', 'max:255'],
            'consents' => ['required', 'array:program_terms,progress_data,leaderboard_display'],
            'consents.program_terms' => ['required', 'string', 'max:255'], 'consents.*' => ['string', 'max:255'],
            'agreements' => ['sometimes', 'array', 'max:50'], 'agreements.*' => ['string', 'max:64']], PasswordPolicy::messages());
        foreach (array_keys($data['agreements'] ?? []) as $id) {
            abort_unless(is_string($id) && preg_match('/\A'.PublicId::PATTERN.'\z/', $id), 422);
        }
        DB::transaction(function () use ($grant, $data): void {
            $member = ProgramMember::query()->whereKey($grant['membership_id'])->lockForUpdate()->firstOrFail();
            $user = User::query()->whereKey($grant['user_id'])->lockForUpdate()->firstOrFail();
            $invitation = DB::table('account_invitations')->where('id', $grant['invitation_id'])->lockForUpdate()->first();
            abort_unless($invitation && AccountActivation::eligible($invitation, $user, $member)
                && (int) $grant['auth_version'] === (int) $user->auth_version && $grant['expires'] > now()->timestamp, 403);
            foreach ($data['consents'] as $type => $version) {
                $policy = MemberConsent::policy($type);
                abort_unless($version === $policy['version'], 409);
                if (! MemberConsent::accepted($user, $type, $version)) {
                    DB::table('user_consents')->insert(['user_id' => $user->id, 'consent_type' => $type,
                        'policy_version' => $version, 'accepted_at' => now()]);
                    AuditLog::record($user->id, 'consent.accepted', 'user', $user->id, 'Activation consent.', [], ['type' => $type, 'version' => $version]);
                }
            }
            $agreements = DB::table('agreements')->where('program_member_id', $member->id)
                ->whereIn('status', ['pending', 'accepted'])->lockForUpdate()->get();
            abort_if(array_diff(array_keys($data['agreements'] ?? []), $agreements->pluck('public_id')->all()), 409);
            foreach ($agreements->where('status', 'pending') as $agreement) {
                abort_unless(($data['agreements'][$agreement->public_id] ?? null) === $agreement->document_version, 409);
                DB::table('agreements')->where('id', $agreement->id)->update(['status' => 'accepted', 'accepted_at' => now(), 'updated_at' => now()]);
                AuditLog::record($user->id, 'agreement.accepted', 'agreement', $agreement->id, 'Activation agreement acceptance.', [], ['version' => $agreement->document_version]);
            }
            $user->forceFill(['name' => $data['name'], 'display_name' => $data['display_name'] ?? null,
                'onboarded_at' => now(), 'status' => 'active', 'password' => $data['password'],
                'remember_token' => null, 'auth_version' => $user->auth_version + 1])->save();
            $member->forceFill(['status' => 'active', 'joined_at' => now()])->save();
            AutomaticMissionAssignment::forMember($member, $user->id);
            PointRules::credit($member->id, PointRules::snapshot('onboarding'), 'onboarding:user:'.$user->id,
                CarbonImmutable::today($member->program->timezone)->toDateString(), $user->id);
            DB::table('sessions')->where('user_id', $user->id)->delete();
            DB::table('account_invitations')->where('id', $invitation->id)->update(['consumed_at' => now()]);
            AccountActivation::revoke($user->id);
            AuditLog::record($user->id, 'account.activation_completed', 'user', $user->id, 'Invitation account activation.', [], []);
        }, 3);
        Auth::guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->noContent();
    }

    private function grant(Request $request): array
    {
        $grant = $request->session()->get('account_grant');
        abort_unless(is_array($grant) && isset($grant['invitation_id'], $grant['user_id'], $grant['membership_id'], $grant['auth_version'], $grant['expires'])
            && $grant['expires'] > now()->timestamp, 403);
        $invitation = DB::table('account_invitations')->where('id', $grant['invitation_id'])->first();
        $user = User::query()->find($grant['user_id']);
        $member = ProgramMember::query()->find($grant['membership_id']);
        abort_unless($invitation && $user && $member && AccountActivation::eligible($invitation, $user, $member)
            && (int) $grant['auth_version'] === (int) $user->auth_version, 403);

        return $grant;
    }
}
