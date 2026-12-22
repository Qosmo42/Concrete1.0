<?php

namespace Tests\MySql;

use App\Models\ProgramMember;
use App\Models\User;
use App\Support\AccountActivation;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\HttpException;

final class ActivationConcurrencyTest extends PhaseTwoTestCase
{
    private function invitation(): array
    {
        $member = $this->member(0);
        $member->forceFill(['status' => 'approved', 'joined_at' => null])->save();
        $member->user->forceFill(['status' => 'inactive', 'phone_e164' => '+628'.random_int(1000000000, 9999999999)])->save();
        $admin = User::factory()->create(['role' => User::OPERATIONAL_ADMIN, 'status' => 'active']);
        $invitation = AccountActivation::invite($member, $admin->id, 'Approved race fixture');
        parse_str(parse_url($invitation['invitation_url'], PHP_URL_FRAGMENT), $fragment);

        return [$member, AccountActivation::grant($fragment['invitation_token']), $admin];
    }

    public function test_concurrent_activation_consumes_invitation_and_rewards_once(): void
    {
        [$member, $grant] = $this->invitation();
        $job = ['operation' => 'completeActivation', 'arguments' => [$grant]];
        $results = $this->race([$job, $job], 'program_members', $member->id);
        $this->assertOutcomes($results, [204, 403]);
        $this->assertSame('active', $member->user->fresh()->status);
        $this->assertSame('active', $member->fresh()->status);
        $this->assertNull($member->user->fresh()->phone_verified_at);
        $this->assertNotNull(DB::table('account_invitations')->where('id', $grant['invitation_id'])->value('consumed_at'));
        $this->assertSame(1, DB::table('point_transactions')->where('idempotency_key', 'onboarding:user:'.$member->user_id)->count());
        $this->assertSame(50, $this->balance($member));
        $this->assertSame(1, DB::table('user_consents')->where('user_id', $member->user_id)->count());
        $this->assertSame(1, DB::table('audit_logs')->where('action', 'account.activation_completed')->where('entity_id', $member->user_id)->count());
    }

    public function test_concurrent_reissue_leaves_only_one_valid_invitation_and_revokes_old_grant(): void
    {
        [$member, $grant, $admin] = $this->invitation();
        $job = ['operation' => 'inviteActivation', 'arguments' => [$member->id, $admin->id]];
        $this->assertOutcomes($this->race([$job, $job], 'program_members', $member->id), [201, 201]);
        $this->assertSame(3, DB::table('account_invitations')->where('user_id', $member->user_id)->count());
        $this->assertSame(1, DB::table('account_invitations')->where('user_id', $member->user_id)->whereNull('revoked_at')->whereNull('consumed_at')->count());
        $this->assertNotNull(DB::table('account_invitations')->where('id', $grant['invitation_id'])->value('revoked_at'));
        $this->assertSame('inactive', $member->user->fresh()->status);
        $this->assertSame(0, $this->balance($member));
    }

    public function test_revocation_committed_while_activation_waits_prevents_both_activations(): void
    {
        [$member, $grant] = $this->invitation();
        $job = ['operation' => 'completeActivation', 'arguments' => [$grant]];
        $results = $this->race([$job, $job], 'program_members', $member->id, function () use ($member): void {
            User::query()->whereKey($member->user_id)->lockForUpdate()->firstOrFail();
            AccountActivation::revoke($member->user_id);
        });
        $this->assertOutcomes($results, [403, 403]);
        $this->assertSame('inactive', $member->user->fresh()->status);
        $this->assertSame('approved', $member->fresh()->status);
        $this->assertSame(0, $this->balance($member));
        $this->assertSame(0, DB::table('user_consents')->where('user_id', $member->user_id)->count());
    }

    public function test_reissue_committed_while_activation_waits_invalidates_both_old_grants(): void
    {
        [$member, $grant, $admin] = $this->invitation();
        $job = ['operation' => 'completeActivation', 'arguments' => [$grant]];
        $results = $this->race([$job, $job], 'program_members', $member->id,
            fn () => AccountActivation::invite($member, $admin->id, 'Reissue during activation'));
        $this->assertOutcomes($results, [403, 403]);
        $this->assertSame('inactive', $member->user->fresh()->status);
        $this->assertSame(0, $this->balance($member));
    }

    public function test_new_enrollment_cannot_credit_onboarding_twice_for_one_account(): void
    {
        [$member, $grant] = $this->invitation();
        $job = ['operation' => 'completeActivation', 'arguments' => [$grant]];
        $this->assertOutcomes($this->race([$job, $job], 'program_members', $member->id), [204, 403]);
        $other = ProgramMember::query()->create(['user_id' => $member->user_id, 'program_id' => $this->member()->program_id,
            'status' => 'approved', 'start_date' => now()->toDateString(), 'end_date' => now()->addDays(89)->toDateString()]);
        $admin = User::factory()->create(['role' => User::OPERATIONAL_ADMIN, 'status' => 'active']);
        try {
            AccountActivation::invite($other, $admin->id, 'Duplicate onboarding attempt');
            $this->fail('Already onboarded account must reject another activation.');
        } catch (HttpException $exception) {
            $this->assertSame(409, $exception->getStatusCode());
        }
        $this->assertSame(1, DB::table('point_transactions')->where('idempotency_key', 'onboarding:user:'.$member->user_id)->count());
    }
}
