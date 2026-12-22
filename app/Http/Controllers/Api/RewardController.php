<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Program;
use App\Models\ProgramMember;
use App\Support\AuditLog;
use App\Support\InAppNotification;
use App\Support\PublicId;
use App\Support\RewardImage;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

class RewardController extends Controller
{
    public const FIELDS = ['rewards.public_id as id', 'programs.public_id as program_id', 'rewards.name',
        'reward_type', 'point_cost', 'stock', 'stock_reserved', 'starts_at', 'expires_at', 'is_active',
        'per_member_quota', 'minimum_program_day', 'fulfillment', 'voucher_valid_days', 'terms', 'info',
        'how_to_use', 'image_path', 'brand', 'discount_label', 'platform', 'voucher_url',
        'voucher_code', 'code_mode', 'rewards.id as _row_id'];

    private const MAX_CODES_PER_REQUEST = 5000;

    public function memberIndex(Request $request, string $membership): JsonResponse
    {
        $member = $request->user()->accessibleMembership($membership);
        $claimedIds = $this->claimedRewardIds($member->id);

        return response()->json($this->memberEligibleQuery($member)->orderBy('rewards.id')
            ->simplePaginate(15, self::FIELDS)->through(fn ($reward) => $this->serialize($reward, forMember: true, claimedRewardIds: $claimedIds)));
    }

    public function memberShow(Request $request, string $membership, string $reward): JsonResponse
    {
        $member = $request->user()->accessibleMembership($membership);

        return response()->json(['data' => $this->serialize($this->memberEligibleQuery($member)
            ->where('rewards.public_id', $reward)->firstOrFail(self::FIELDS), forMember: true, claimedRewardIds: $this->claimedRewardIds($member->id))]);
    }

    /** Rewards already claimed by this member (any non-voided status) - used to badge "Claimed" in the catalog. */
    private function claimedRewardIds(int $memberId): array
    {
        return DB::table('reward_claims')->where('program_member_id', $memberId)
            ->whereNotIn('status', ['cancelled', 'rejected', 'reversed'])->pluck('reward_id')->all();
    }

    private function memberEligibleQuery(object $member): Builder
    {
        $today = CarbonImmutable::today($member->program->timezone)->toDateString();
        $day = (int) CarbonImmutable::parse($member->start_date, $member->program->timezone)
            ->diffInDays(CarbonImmutable::today($member->program->timezone)) + 1;
        $query = $this->query()->where('rewards.program_id', $member->program_id)->where('is_active', true)
            ->where('minimum_program_day', '<=', max(0, $day))
            ->where(fn ($query) => $query->whereNull('starts_at')->orWhere('starts_at', '<=', now()))
            ->where(fn ($query) => $query->whereNull('expires_at')->orWhere('expires_at', '>', now()));
        if ($member->status !== 'active' || $today < $member->start_date || $today > $member->end_date) {
            $query->whereRaw('1 = 0');
        }

        return $query;
    }

    public function index(Request $request): JsonResponse
    {
        $filters = $request->validate(['program' => ['nullable', PublicId::RULE], 'q' => ['nullable', 'string', 'max:100'],
            'status' => ['nullable', 'in:active,inactive,archived,expired']]);
        $search = trim((string) ($filters['q'] ?? ''));
        $status = $filters['status'] ?? null;
        $archived = $status === 'archived';
        $expired = $status === 'expired';
        // A reward past its expires_at is "Kadaluwarsa" the instant that moment passes, computed
        // live from now() rather than a stored flag a job would need to flip - the same approach
        // already used for an issued platform voucher claim's own expiry.
        $query = $this->query($archived)
            ->when($archived, fn ($query) => $query->whereNotNull('rewards.archived_at'))
            ->when($expired, fn ($query) => $query->whereNotNull('rewards.expires_at')->where('rewards.expires_at', '<=', now()))
            ->when($filters['program'] ?? null, fn ($query, $program) => $query->where('programs.public_id', $program))
            ->when($search !== '', fn ($query) => $query->where('rewards.name', 'like', '%'.addcslashes($search, '%_\\').'%'))
            ->when(! $archived && ! $expired && $status, fn ($query) => $query->where('is_active', $status === 'active')
                ->where(fn ($query) => $query->whereNull('rewards.expires_at')->orWhere('rewards.expires_at', '>', now())));

        return response()->json($query->orderByDesc('rewards.id')->simplePaginate(15, self::FIELDS)->through($this->serialize(...)));
    }

    public function show(string $reward): JsonResponse
    {
        return response()->json(['data' => $this->serialize($this->query()->where('rewards.public_id', $reward)->firstOrFail(self::FIELDS))]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $this->validated($request);
        $codes = $this->takeCodes($data);
        if (($data['code_mode'] ?? null) === 'unique') {
            if ($codes === []) {
                throw ValidationException::withMessages(['voucher_codes' => 'Tempel minimal satu kode voucher.']);
            }
            $data['stock'] = count($codes);
        }

        return DB::transaction(function () use ($request, $data, $codes): JsonResponse {
            $id = DB::table('rewards')->insertGetId($data);
            $this->addCodes($id, $codes);
            AuditLog::record($request->user()->id, 'reward.created', 'reward', $id, $request->input('reason'), [], $data + ['codes_added' => count($codes)]);
            $reward = $this->query()->where('rewards.id', $id)->first(self::FIELDS);
            if ($data['is_active']) {
                ProgramMember::query()->forKol()->accessible()->whereRelation('user', 'status', 'active')
                    ->where('program_id', $data['program_id'])->orderBy('id')
                    ->chunkById(100, function ($members) use ($reward): void {
                        foreach ($members as $member) {
                            InAppNotification::send($member->id, 'new_reward', 'reward-published:'.$reward->id,
                                ['resource_id' => $reward->id, 'status' => 'published']);
                        }
                    });
            }

            return response()->json(['data' => $this->serialize($reward)], 201);
        }, 3);
    }

    public function update(Request $request, string $reward): JsonResponse
    {
        $data = $this->validated($request);
        $codes = $this->takeCodes($data);
        $imageChanged = array_key_exists('image_path', $data);

        return DB::transaction(function () use ($request, $reward, $data, $codes, $imageChanged): JsonResponse {
            $record = DB::table('rewards')->where('public_id', $reward)->whereNull('archived_at')->lockForUpdate()->first();
            abort_if($record === null, 404);
            $hasClaims = DB::table('reward_claims')->where('reward_id', $record->id)->exists();
            if (isset($data['code_mode'])) {
                abort_if($hasClaims && $record->code_mode !== $data['code_mode'], 409, 'Reward yang sudah diklaim tidak dapat mengubah jenis kode.');
                $codeRows = DB::table('reward_voucher_codes')->where('reward_id', $record->id);
                if ($data['code_mode'] === 'unique') {
                    if ((clone $codeRows)->count() + count($codes) === 0) {
                        throw ValidationException::withMessages(['voucher_codes' => 'Tempel minimal satu kode voucher.']);
                    }
                    // Stock mirrors the codes still unassigned, so a claim can never run out of codes mid-way.
                    $data['stock'] = (clone $codeRows)->whereNull('reward_claim_id')->count() + count($codes);
                } else {
                    $codeRows->whereNull('reward_claim_id')->delete();
                }
            }
            abort_if($data['stock'] < $record->stock_reserved, 409, 'Kuota tidak boleh kurang dari jumlah yang sedang direservasi klaim.');
            abort_if($hasClaims && ((int) $record->program_id !== $data['program_id']
                || $record->reward_type !== $data['reward_type']), 409, 'Reward yang sudah diklaim tidak dapat mengubah program atau jenis reward.');
            $oldImagePath = $record->image_path;
            DB::table('rewards')->where('id', $record->id)->update($data);
            $this->addCodes($record->id, $codes);
            AuditLog::record($request->user()->id, 'reward.updated', 'reward', $record->id,
                $request->input('reason'), array_intersect_key((array) $record, $data), $data + ['codes_added' => count($codes)]);
            if ($imageChanged && $oldImagePath && $oldImagePath !== $data['image_path']) {
                RewardImage::delete($oldImagePath);
            }

            return $this->show($reward);
        }, 3);
    }

    public function destroy(Request $request, string $reward): Response
    {
        $request->validate(['reason' => ['required', 'string', 'max:1000']]);
        DB::transaction(function () use ($request, $reward): void {
            $record = DB::table('rewards')->where('public_id', $reward)->lockForUpdate()->first();
            abort_if($record === null, 404);
            if ($record->archived_at !== null) {
                return;
            }
            DB::table('rewards')->where('id', $record->id)->update(['is_active' => false, 'archived_at' => now()]);
            AuditLog::record($request->user()->id, 'reward.archived', 'reward', $record->id,
                $request->input('reason'), ['is_active' => $record->is_active], ['is_active' => false]);
        }, 3);

        return response()->noContent();
    }

    /**
     * Undoes destroy(): brings an archived reward back to the live catalog. It reappears as active
     * (is_active=true) regardless of what it was set to right before archiving, since "archived" is
     * the only state that actually hid it - there is no separate memory of a pre-archive is_active
     * value worth preserving.
     */
    public function restore(Request $request, string $reward): Response
    {
        $request->validate(['reason' => ['required', 'string', 'max:1000']]);
        DB::transaction(function () use ($request, $reward): void {
            $record = DB::table('rewards')->where('public_id', $reward)->whereNotNull('archived_at')->lockForUpdate()->first();
            abort_if($record === null, 404);
            DB::table('rewards')->where('id', $record->id)->update(['archived_at' => null, 'is_active' => true]);
            AuditLog::record($request->user()->id, 'reward.restored', 'reward', $record->id,
                $request->input('reason'), ['archived_at' => $record->archived_at, 'is_active' => (bool) $record->is_active],
                ['archived_at' => null, 'is_active' => true]);
        }, 3);

        return response()->noContent();
    }

    /**
     * Only offered on an already-archived reward (the admin table's "Hapus permanen" icon never
     * shows otherwise). reward_claims keeps a restrict-on-delete foreign key to rewards, so this
     * refuses once the reward has ever been claimed - a true hard delete only makes sense for one
     * nobody redeemed. reward_voucher_codes cascades, so unique codes are cleaned up automatically.
     */
    public function forceDestroy(Request $request, string $reward): Response
    {
        $request->validate(['reason' => ['required', 'string', 'max:1000']]);
        DB::transaction(function () use ($request, $reward): void {
            $record = DB::table('rewards')->where('public_id', $reward)->whereNotNull('archived_at')->lockForUpdate()->first();
            abort_if($record === null, 404);
            abort_if(DB::table('reward_claims')->where('reward_id', $record->id)->exists(),
                409, 'Reward ini pernah diklaim dan tidak bisa dihapus permanen.');
            DB::table('rewards')->where('id', $record->id)->delete();
            AuditLog::record($request->user()->id, 'reward.deleted', 'reward', $record->id, $request->input('reason'), (array) $record, []);
            if ($record->image_path) {
                RewardImage::delete($record->image_path);
            }
        }, 3);

        return response()->noContent();
    }

    private function query(bool $includeArchived = false): Builder
    {
        return DB::table('rewards')->leftJoin('programs', 'programs.id', '=', 'rewards.program_id')
            ->when(! $includeArchived, fn ($query) => $query->whereNull('archived_at'));
    }

    private function validated(Request $request): array
    {
        if ($request->input('reward_type') === 'platform_voucher') {
            return $this->validatedPlatformVoucher($request);
        }
        $data = $request->validate([
            'program_id' => ['required', PublicId::RULE],
            'name' => ['required', 'string', 'max:255'],
            'reward_type' => ['required', 'in:voucher,discount,gift'],
            'point_cost' => ['required', 'integer', 'between:1,2147483647'],
            'stock' => ['required', 'integer', 'between:0,2147483647'],
            'starts_at' => ['required', 'date', 'after_or_equal:1970-01-01T00:00:01Z', 'before_or_equal:2038-01-19T03:14:07Z'],
            'expires_at' => ['required', 'date', 'after:starts_at', 'before_or_equal:2038-01-19T03:14:07Z'],
            'is_active' => ['required', 'boolean'],
            'per_member_quota' => ['required', 'integer', 'between:1,1000'],
            'minimum_program_day' => ['required', 'integer', 'between:1,65535'],
            'fulfillment' => ['required', 'in:manual'],
            'voucher_valid_days' => ['required', 'integer', 'between:1,365'],
            'terms' => ['required', 'string', 'max:5000'],
            'info' => ['nullable', 'string', 'max:5000'],
            'how_to_use' => ['nullable', 'string', 'max:5000'],
            'image' => array_merge(['nullable'], RewardImage::validationRules()),
            'remove_image' => ['nullable', 'boolean'],
            'reason' => ['required', 'string', 'max:1000'],
        ]);
        unset($data['reason']);
        $program = Program::query()->where('public_id', $data['program_id'])->firstOrFail();
        if ($data['minimum_program_day'] > $program->duration_days) {
            throw ValidationException::withMessages(['minimum_program_day' => 'The day exceeds program duration.']);
        }
        $data['program_id'] = $program->id;
        foreach (['starts_at', 'expires_at'] as $field) {
            $data[$field] = CarbonImmutable::parse($data[$field])->utc();
        }
        $data['info'] = $data['info'] ?? null;
        $data['how_to_use'] = $data['how_to_use'] ?? null;
        $image = $data['image'] ?? null;
        $removeImage = filter_var($data['remove_image'] ?? false, FILTER_VALIDATE_BOOLEAN);
        unset($data['image'], $data['remove_image']);
        if ($image) {
            $data['image_path'] = RewardImage::store($image);
        } elseif ($removeImage) {
            $data['image_path'] = null;
        }

        return $data;
    }

    /**
     * The only reward kind offered for new creation per PIC policy: a digital discount voucher
     * (Shopee/TikTok Shop). point_cost is reused as an unlock threshold here, not a spend - the
     * member's balance is never debited (see RewardRedemption::claimPlatformVoucher).
     */
    private function validatedPlatformVoucher(Request $request): array
    {
        $validator = Validator::make($request->all(), [
            'program_id' => ['required', PublicId::RULE],
            'name' => ['required', 'string', 'max:255'],
            'reward_type' => ['required', 'in:platform_voucher'],
            'brand' => ['required', 'string', 'max:255'],
            'discount_label' => ['required', 'string', 'max:100'],
            'point_cost' => ['required', 'integer', 'between:0,2147483647'],
            // Not a fixed list: admin manages the platform catalog via reward_platforms (see
            // RewardPlatformController), so any saved platform's slug is accepted here.
            'platform' => ['required', 'string', 'exists:reward_platforms,slug'],
            // Any http(s) destination - product page, voucher page or storefront. No distinction is
            // made between those anymore; code_mode alone decides whether/how a code is handed out.
            'voucher_url' => ['required', 'url', 'max:2048', 'regex:/^https?:\/\//i'],
            // shared: one code for everyone. unique: one code per member, pasted in voucher_codes.
            'code_mode' => ['sometimes', 'in:shared,unique'],
            'voucher_code' => ['nullable', 'string', 'max:64'],
            'voucher_codes' => ['nullable', 'string', 'max:400000'],
            // In unique mode stock is derived from the codes, never typed in.
            'stock' => ['exclude_if:code_mode,unique', 'required', 'integer', 'between:1,2147483647'],
            'starts_at' => ['required', 'date', 'after_or_equal:1970-01-01T00:00:01Z', 'before_or_equal:2038-01-19T03:14:07Z'],
            'expires_at' => ['required', 'date', 'after:starts_at', 'before_or_equal:2038-01-19T03:14:07Z'],
            'is_active' => ['required', 'boolean'],
            'terms' => ['required', 'string', 'max:5000'],
            'how_to_use' => ['nullable', 'string', 'max:5000'],
            'image' => array_merge(['nullable'], RewardImage::validationRules()),
            'remove_image' => ['nullable', 'boolean'],
            'reason' => ['required', 'string', 'max:1000'],
        ]);
        // voucher_code is required only in shared mode: a unique-codes voucher takes its codes from
        // voucher_codes instead. Reported in the same validation pass as every other field, not
        // caught separately afterwards.
        $validator->after(function ($validator) use ($request): void {
            $codeMode = $request->input('code_mode', 'shared');
            if ($codeMode !== 'unique' && trim((string) $request->input('voucher_code', '')) === '') {
                $validator->errors()->add('voucher_code', 'Kode voucher wajib diisi.');
            }
        });
        $data = $validator->validate();
        unset($data['reason']);
        $program = Program::query()->where('public_id', $data['program_id'])->firstOrFail();
        $data['program_id'] = $program->id;
        foreach (['starts_at', 'expires_at'] as $field) {
            $data[$field] = CarbonImmutable::parse($data[$field])->utc();
        }
        $data['code_mode'] = $data['code_mode'] ?? 'shared';
        if ($data['code_mode'] === 'unique') {
            $data['voucher_code'] = null;
            $data['stock'] = 0;
        }
        $data['per_member_quota'] = 1;
        $data['minimum_program_day'] = 1;
        $data['voucher_valid_days'] = 30;
        $data['fulfillment'] = 'manual';
        $data['how_to_use'] = $data['how_to_use'] ?? null;
        $image = $data['image'] ?? null;
        $removeImage = filter_var($data['remove_image'] ?? false, FILTER_VALIDATE_BOOLEAN);
        unset($data['image'], $data['remove_image']);
        if ($image) {
            $data['image_path'] = RewardImage::store($image);
        } elseif ($removeImage) {
            $data['image_path'] = null;
        }

        return $data;
    }

    /** Pulls the pasted unique codes out of the validated data (they are not a rewards column). */
    private function takeCodes(array &$data): array
    {
        $raw = (string) ($data['voucher_codes'] ?? '');
        unset($data['voucher_codes']);
        $codes = preg_split('/[\s,;]+/', $raw, -1, PREG_SPLIT_NO_EMPTY);
        $error = match (true) {
            count($codes) > self::MAX_CODES_PER_REQUEST => 'Maksimal '.self::MAX_CODES_PER_REQUEST.' kode per simpan.',
            count($codes) !== count(array_unique($codes)) => 'Ada kode ganda di daftar yang ditempel.',
            collect($codes)->contains(fn ($code) => strlen($code) > 64) => 'Satu kode maksimal 64 karakter.',
            default => null,
        };
        if ($error !== null) {
            throw ValidationException::withMessages(['voucher_codes' => $error]);
        }

        return $codes;
    }

    private function addCodes(int $rewardId, array $codes): void
    {
        foreach (array_chunk($codes, 500) as $chunk) {
            if (DB::table('reward_voucher_codes')->where('reward_id', $rewardId)->whereIn('code', $chunk)->exists()) {
                throw ValidationException::withMessages(['voucher_codes' => 'Sebagian kode sudah pernah ditambahkan ke voucher ini.']);
            }
            DB::table('reward_voucher_codes')->insert(array_map(fn ($code) => ['reward_id' => $rewardId, 'code' => $code], $chunk));
        }
    }

    private function serialize(object $reward, bool $forMember = false, ?array $claimedRewardIds = null): object
    {
        $reward->is_active = (bool) $reward->is_active;
        // Computed live from now(), never a stored flag: the instant expires_at passes, the admin
        // table must show "Kadaluwarsa" without waiting on a scheduled job to flip anything.
        $reward->is_expired = $reward->expires_at !== null && CarbonImmutable::parse($reward->expires_at, 'UTC')->lte(now());
        foreach (['point_cost', 'stock', 'stock_reserved', 'per_member_quota', 'minimum_program_day', 'voucher_valid_days'] as $field) {
            $reward->{$field} = (int) $reward->{$field};
        }
        foreach (['starts_at', 'expires_at'] as $field) {
            $reward->{$field} = $reward->{$field} === null ? null : CarbonImmutable::parse($reward->{$field}, 'UTC')->toIso8601String();
        }
        $reward->image_url = RewardImage::url($reward->image_path);
        unset($reward->image_path);
        if ($forMember) {
            $reward->claimed = $claimedRewardIds !== null && in_array((int) $reward->_row_id, $claimedRewardIds, true);
            if ($reward->reward_type === 'platform_voucher') {
                // The code and link are only revealed once a member actually claims the reward.
                unset($reward->voucher_code, $reward->voucher_url);
            }
        }
        if (! $forMember && $reward->code_mode === 'unique') {
            $codes = DB::table('reward_voucher_codes')->where('reward_id', $reward->_row_id);
            $reward->codes_total = (clone $codes)->count();
            $reward->codes_available = (clone $codes)->whereNull('reward_claim_id')->count();
        }
        unset($reward->_row_id);

        return $reward;
    }
}
