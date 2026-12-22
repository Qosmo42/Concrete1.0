<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ProgramMember;
use App\Models\User;
use App\Support\AuditLog;
use App\Support\MemberConsent;
use App\Support\PrivateMedia;
use App\Support\PersonalDataCsv;
use App\Support\TrackerAccess;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class PrivacyController extends Controller
{
    private const TABLES = ['weights' => 'weight_entries', 'activities' => 'activity_logs', 'photos' => 'progress_photos'];

    public function update(Request $request, string $membership, string $kind, string $entry)
    {
        $member = $request->user()->accessibleMembership($membership);
        $rules = match ($kind) {
            'weights' => ['measured_on' => ['required', 'date_format:Y-m-d'], 'weight_kg' => ['required', 'numeric', 'decimal:0,2', 'between:0.01,9999.99']],
            'activities' => ['activity_date' => ['required', 'date_format:Y-m-d'], 'activity_type' => ['required', 'in:walking,gym,cycling,other'],
                'duration_minutes' => ['nullable', 'integer', 'between:1,65535'], 'notes' => ['nullable', 'string', 'max:65535']],
            'photos' => ['captured_on' => ['required', 'date_format:Y-m-d'], 'angle' => ['required', 'in:front,side']],
        };
        $data = $request->validate($rules);
        DB::transaction(function () use ($request, $member, $kind, $entry, $data): void {
            $member = ProgramMember::query()->whereKey($member->id)->lockForUpdate()->firstOrFail();
            $user = User::query()->whereKey($request->user()->id)->lockForUpdate()->firstOrFail();
            abort_unless($user->role === User::MEMBER && $user->status === 'active', 403);
            foreach (['program_terms', 'progress_data'] as $type) {
                abort_unless(MemberConsent::accepted($user, $type, MemberConsent::policy($type)['version']), 403);
            }
            $record = DB::table(self::TABLES[$kind])->where('program_member_id', $member->id)->where('public_id', $entry)->lockForUpdate()->first();
            abort_if(! $record, 404);
            if (in_array($kind, ['weights', 'photos'], true)) {
                $field = $kind === 'weights' ? 'measured_on' : 'captured_on';
                TrackerAccess::validateDate($member, $field, $data[$field]);
                if ($kind === 'weights' && DB::table('weight_entries')->where('program_member_id', $member->id)
                    ->where('measured_on', $data['measured_on'])->where('id', '!=', $record->id)->exists()) {
                    throw ValidationException::withMessages(['measured_on' => 'Weight has already been recorded for this date.']);
                }
            }
            DB::table(self::TABLES[$kind])->where('id', $record->id)->update($data);
            AuditLog::record($request->user()->id, 'tracker.corrected', $kind, $record->id, 'Member requested correction.', [], ['fields' => array_keys($data)]);
        }, 3);

        return response()->noContent();
    }

    public function destroy(Request $request, string $membership, string $kind, string $entry)
    {
        $member = $this->owned($request, $membership);
        DB::transaction(function () use ($request, $member, $kind, $entry): void {
            $record = DB::table(self::TABLES[$kind])->where('program_member_id', $member->id)->where('public_id', $entry)->lockForUpdate()->first();
            abort_if(! $record, 404);
            if ($kind === 'photos') {
                DB::table('private_file_deletions')->insertOrIgnore(['file_key' => $record->private_file_key, 'created_at' => now()]);
            }
            DB::table(self::TABLES[$kind])->where('id', $record->id)->delete();
            AuditLog::record($request->user()->id, 'tracker.deleted', $kind, $record->id, 'Member requested erasure.', [], []);
        }, 3);

        return response()->noContent();
    }

    public function index(Request $request, string $membership)
    {
        $member = $this->owned($request, $membership);

        return response()->json(DB::table('privacy_requests')->where('program_member_id', $member->id)->orderByDesc('id')
            ->simplePaginate(25, ['public_id as id', 'type', 'status', 'created_at', 'completed_at']));
    }

    public function store(Request $request, string $membership)
    {
        $member = $this->owned($request, $membership);
        $data = $request->validate(['type' => ['required', 'in:export'],
            'idempotency_key' => ['required', 'alpha_dash:ascii', 'lowercase', 'max:128']]);

        return DB::transaction(function () use ($request, $member, $data) {
            $locked = ProgramMember::query()->whereKey($member->id)->lockForUpdate()->firstOrFail();
            abort_if($locked->status === 'deleted', 403);
            $prior = DB::table('privacy_requests')->where('program_member_id', $member->id)->where('idempotency_key', $data['idempotency_key'])->first();
            if ($prior) {
                abort_unless($prior->type === $data['type'], 409);

                return response()->json(['data' => ['id' => $prior->public_id, 'status' => $prior->status]]);
            }
            $id = DB::table('privacy_requests')->insertGetId(['program_member_id' => $member->id, 'type' => $data['type'],
                'idempotency_key' => $data['idempotency_key'], 'status' => 'completed',
                'created_at' => now(), 'completed_at' => now()]);
            AuditLog::record($request->user()->id, 'privacy.requested', 'privacy_request', $id, 'Member data request.', [], ['type' => $data['type']]);

            return response()->json(['data' => ['id' => DB::table('privacy_requests')->where('id', $id)->value('public_id'),
                'status' => 'completed']], 201);
        }, 3);
    }

    public function export(Request $request, string $membership, string $privacy)
    {
        $member = $this->owned($request, $membership);
        abort_unless(DB::table('privacy_requests')->where('program_member_id', $member->id)->where('public_id', $privacy)
            ->where('type', 'export')->where('status', 'completed')->exists(), 404);
        AuditLog::record($request->user()->id, 'privacy.exported', 'program_member', $member->id, 'Owner data download.', [], []);

        return PersonalDataCsv::download([
            'profile' => [['id' => $request->user()->public_id] + $request->user()->only(['name', 'email', 'phone', 'display_name', 'instagram_handle', 'tiktok_handle'])],
            'initial_measurements' => [$member->only(['initial_weight_kg', 'initial_height_cm'])],
            'weights' => DB::table('weight_entries')->where('program_member_id', $member->id)->select('public_id as id', 'measured_on', 'weight_kg')->cursor(),
            'activities' => DB::table('activity_logs')->where('program_member_id', $member->id)->select('public_id as id', 'activity_type', 'activity_date', 'duration_minutes', 'notes')->cursor(),
            'photos' => DB::table('progress_photos')->where('program_member_id', $member->id)->select('public_id as id', 'captured_on', 'angle')->cursor(),
            'consents' => DB::table('user_consents')->where('user_id', $member->user_id)->select('consent_type', 'policy_version', 'accepted_at', 'withdrawn_at')->cursor(),
            'points' => DB::table('point_transactions')->where('program_member_id', $member->id)->select('public_id as id', 'event_type', 'points_delta', 'ranking_eligible', 'created_at')->cursor(),
            'checkins' => DB::table('daily_checkins')->where('program_member_id', $member->id)->select('public_id as id', 'checkin_date', 'checked_in_at')->cursor(),
            'agreements' => DB::table('agreements')->where('program_member_id', $member->id)->select('public_id as id', 'document_version', 'status', 'accepted_at', 'sha256')->cursor(),
            'submissions' => DB::table('mission_submissions as s')->join('mission_assignments as a', 'a.id', '=', 's.mission_assignment_id')
                ->where('a.program_member_id', $member->id)->select('s.public_id as id', 's.version', 's.content_url', 's.status', 's.submitted_at')->cursor(),
            'referrals' => DB::table('referral_invites')->where('referrer_program_member_id', $member->id)
                ->select('public_id as id', 'status', 'bonus_points', 'candidate_joined_at', 'created_at')->cursor(),
            'reward_claims' => DB::table('reward_claims')->where('program_member_id', $member->id)
                ->select('public_id as id', 'points_spent', 'status', 'claimed_at', 'fulfilled_at')->cursor(),
        ], 'hai-data-pribadi-program-'.$member->public_id.'-'.now()->format('Y-m-d').'.csv');
    }

    public function exportPhoto(Request $request, string $membership, string $privacy, string $photo)
    {
        $member = $this->owned($request, $membership);
        abort_unless(DB::table('privacy_requests')->where('program_member_id', $member->id)->where('public_id', $privacy)
            ->where('type', 'export')->where('status', 'completed')->exists(), 404);
        $key = DB::table('progress_photos')->where('program_member_id', $member->id)->where('public_id', $photo)->value('private_file_key');
        abort_unless($key, 404);

        return PrivateMedia::download($key);
    }

    private function owned(Request $request, string $membership): ProgramMember
    {
        return ProgramMember::query()->where('user_id', $request->user()->id)->where('public_id', $membership)->firstOrFail();
    }
}
