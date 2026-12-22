<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\AuditLog;
use App\Support\PointRules;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class PointRuleController extends Controller
{
    public function index(Request $request)
    {
        $filters = $request->validate(['rule' => ['sometimes', 'required', 'uuid:4', 'lowercase'],
            'active' => ['sometimes', 'boolean']]);

        return response()->json(DB::table('point_rules')
            ->when(isset($filters['rule']), fn ($query) => $query->where('public_id', $filters['rule']))
            ->when($filters['active'] ?? false, fn ($query) => $query->where('is_active', true)
                // Legacy missions still resolve their original policy; new configuration uses separate content keys.
                ->where('event_type', '<>', 'instagram_reels_tiktok')
                ->where('effective_from', '<=', now())
                ->where(fn ($q) => $q->whereNull('effective_until')->orWhere('effective_until', '>', now())))
            ->orderByDesc('id')->simplePaginate(25,
            ['public_id as id', 'event_type', 'points', 'ranking_eligible', 'is_active', 'effective_from', 'effective_until'])
            ->through(function ($rule) {
                $rule->points = (int) $rule->points;
                $rule->ranking_eligible = (bool) $rule->ranking_eligible;
                $rule->is_active = (bool) $rule->is_active;

                return $rule;
            }), 200, ['Cache-Control' => 'no-store']);
    }

    public function store(Request $request)
    {
        return $this->write($request, null);
    }

    public function update(Request $request, string $rule)
    {
        return $this->write($request, $rule);
    }

    private function write(Request $request, ?string $rule)
    {
        $data = $request->validate(['event_type' => ['required', Rule::in(array_diff(PointRules::EVENTS, ['instagram_reels_tiktok']))],
            'points' => ['required', 'integer', 'between:0,1000000'], 'ranking_eligible' => ['required', 'boolean'],
            'idempotency_key' => ['required', 'alpha_dash:ascii', 'lowercase', 'max:128'],
            'reason' => ['sometimes', 'nullable', 'string', 'max:1000']]);
        $data['reason'] ??= 'Versi aturan poin disimpan oleh Admin.';
        abort_if($data['event_type'] === 'referral_bonus' && $data['ranking_eligible'], 422);

        return DB::transaction(function () use ($request, $rule, $data) {
            // All policy writers serialize on the first staff account, including new events.
            User::query()->where('role', User::OPERATIONAL_ADMIN)->orderBy('id')->lockForUpdate()->firstOrFail();
            $key = 'point-policy:'.$request->user()->id.':'.$data['idempotency_key'];
            $hash = hash('sha256', json_encode([$rule, $data['event_type'], (int) $data['points'], (bool) $data['ranking_eligible'], $data['reason']], JSON_THROW_ON_ERROR));
            $replay = DB::table('point_rules')->where('request_key', $key)->first();
            if ($replay) {
                abort_unless(hash_equals($replay->request_hash, $hash), 409);

                return response()->json(['data' => ['id' => $replay->public_id]]);
            }
            $prior = $rule === null ? null : DB::table('point_rules')->where('public_id', $rule)->first();
            abort_if($rule !== null && $prior === null, 404);
            abort_if($prior && ($prior->event_type !== $data['event_type'] || ! $prior->is_active), 409);
            DB::table('point_rules')->where('event_type', $data['event_type'])->where('is_active', true)
                ->update(['is_active' => false, 'effective_until' => now()]);
            $id = DB::table('point_rules')->insertGetId(['event_type' => $data['event_type'], 'points' => $data['points'],
                'ranking_eligible' => $data['ranking_eligible'], 'is_active' => true, 'effective_from' => now(),
                'request_key' => $key, 'request_hash' => $hash]);
            AuditLog::record($request->user()->id, 'point_rule.versioned', 'point_rule', $id, $data['reason'],
                $prior ? ['points' => $prior->points] : [], ['points' => $data['points'], 'event_type' => $data['event_type']]);

            return response()->json(['data' => ['id' => DB::table('point_rules')->where('id', $id)->value('public_id')]], 201);
        }, 3);
    }

    public function destroy(Request $request, string $rule)
    {
        $data = $request->validate(['reason' => ['sometimes', 'nullable', 'string', 'max:1000']]);
        $data['reason'] ??= 'Aturan poin dinonaktifkan oleh Admin.';
        DB::transaction(function () use ($request, $rule, $data): void {
            User::query()->where('role', User::OPERATIONAL_ADMIN)->orderBy('id')->lockForUpdate()->firstOrFail();
            $record = DB::table('point_rules')->where('public_id', $rule)->lockForUpdate()->first();
            abort_if($record === null, 404);
            if ($record->is_active) {
                abort_if(in_array($record->event_type, ['onboarding', 'daily_checkin', 'referral_bonus',
                    'instagram_story', 'instagram_reels', 'tiktok'], true),
                    409, 'Aturan poin ini wajib untuk alur sistem dan tidak dapat dihapus. Gunakan Edit untuk menerbitkan versi baru.');
                $usedByMissions = DB::table('missions as m')->where('m.point_event', $record->event_type)
                    ->where(fn ($query) => $query->where('m.status', 'published')
                        ->orWhereExists(fn ($assignments) => $assignments->selectRaw('1')->from('mission_assignments as a')
                            ->whereColumn('a.mission_id', 'm.id')->whereIn('a.status', ['to_do', 'revision', 'submitted'])
                            ->whereNull('a.point_snapshot_json')))->exists();
                abort_if($usedByMissions, 409,
                    'Aturan poin masih digunakan oleh misi published atau assignment aktif tanpa snapshot. Gunakan Edit atau arsipkan misi terkait terlebih dahulu.');
                DB::table('point_rules')->where('id', $record->id)->update(['is_active' => false, 'effective_until' => now()]);
                AuditLog::record($request->user()->id, 'point_rule.retired', 'point_rule', $record->id, $data['reason'], [], []);
            }
        }, 3);

        return response()->noContent();
    }
}
