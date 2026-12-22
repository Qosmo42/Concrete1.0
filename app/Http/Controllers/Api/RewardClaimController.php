<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Support\PublicId;
use App\Support\RewardImage;
use App\Support\RewardRedemption;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class RewardClaimController extends Controller
{
    private const FIELDS = ['c.public_id as id', 'r.public_id as reward_id', 'r.name as reward_name', 'r.reward_type',
        'pm.public_id as program_member_id', 'c.points_spent', 'c.status', 'c.claimed_at', 'c.expires_at', 'c.verified_at',
        'c.fulfilled_at', 'c.policy_json', 'r.image_path'];

    public function store(Request $request, string $membership): JsonResponse
    {
        $data = $request->validate([
            'reward_id' => ['required', PublicId::RULE],
            'idempotency_key' => ['required', 'alpha_dash:ascii', 'lowercase', 'max:128'],
        ]);
        $result = RewardRedemption::claim($request->user()->id, $membership, $data['reward_id'], $data['idempotency_key']);

        return $this->response($result['record']->public_id, $result['created'] ? 201 : 200);
    }

    public function memberIndex(Request $request, string $membership): JsonResponse
    {
        $member = $request->user()->accessibleMembership($membership);

        return response()->json($this->query()->where('c.program_member_id', $member->id)
            ->orderByDesc('c.id')->simplePaginate(15, self::FIELDS)->through($this->withVoucherDetails(...)));
    }

    public function memberShow(Request $request, string $membership, string $claim): JsonResponse
    {
        $member = $request->user()->accessibleMembership($membership);

        return response()->json(['data' => $this->withVoucherDetails($this->query()->where('c.program_member_id', $member->id)
            ->where('c.public_id', $claim)->firstOrFail(self::FIELDS))]);
    }

    public function index(Request $request): JsonResponse
    {
        $filters = $request->validate(['program' => ['nullable', PublicId::RULE], 'q' => ['nullable', 'string', 'max:100'],
            'status' => ['nullable', 'in:pending_verification,issued,fulfilled,rejected,cancelled,expired,reversed']]);
        $search = trim((string) ($filters['q'] ?? ''));
        $like = '%'.addcslashes($search, '%_\\').'%';
        $query = $this->query()
            ->when($filters['program'] ?? null, fn ($query, $program) => $query->whereExists(fn ($sub) => $sub->selectRaw('1')
                ->from('programs as p')->whereColumn('p.id', 'pm.program_id')->where('p.public_id', $program)))
            ->when($search !== '', fn ($query) => $query->where(fn ($match) => $match->where('u.name', 'like', $like)->orWhere('r.name', 'like', $like)))
            ->when($filters['status'] ?? null, fn ($query, $state) => $query->where('c.status', $state));

        return response()->json($query->orderByDesc('c.id')
            ->simplePaginate(15, [...self::FIELDS, 'u.name as member_name', 'c.fulfillment_reference'])->through($this->withVoucherDetails(...)));
    }

    public function show(string $claim): JsonResponse
    {
        return $this->response($claim, operational: true);
    }

    public function cancel(Request $request, string $membership, string $claim): JsonResponse
    {
        $this->memberShow($request, $membership, $claim);
        $data = $request->validate(['reason' => ['required', 'string', 'max:1000']]);
        RewardRedemption::transition($request->user()->id, $claim, 'cancel', $data['reason'], true);

        return $this->response($claim);
    }

    public function transition(Request $request, string $claim): JsonResponse
    {
        $data = $request->validate([
            'action' => ['required', 'in:approve,reject,cancel,reverse,fulfill,expire'],
            'reason' => ['required', 'string', 'max:1000'],
            'fulfillment_reference' => ['required_if:action,fulfill', 'string', 'max:255'],
        ]);
        RewardRedemption::transition($request->user()->id, $claim, $data['action'], $data['reason'], false, $data['fulfillment_reference'] ?? null);

        return $this->response($claim, operational: true);
    }

    private function response(string $claim, int $status = 200, bool $operational = false): JsonResponse
    {
        return response()->json(['data' => $this->withVoucherDetails($this->query()->where('c.public_id', $claim)->firstOrFail(
            $operational ? [...self::FIELDS, 'u.name as member_name', 'c.fulfillment_reference'] : self::FIELDS))], $status);
    }

    /**
     * policy_json snapshots the reward as of claim time (so a later admin edit can't change what
     * a member already received), but its legacy shape also carries internal policy flags
     * (approval_required, refund_expired, ...) that must never reach a client. Only a platform
     * voucher's public fields are lifted out; the raw column is always stripped.
     */
    private function withVoucherDetails(object $claim): object
    {
        if ($claim->reward_type === 'platform_voucher') {
            $policy = json_decode($claim->policy_json ?? '{}', true, flags: JSON_THROW_ON_ERROR);
            $claim->brand = $policy['brand'] ?? null;
            $claim->discount_label = $policy['discount_label'] ?? null;
            $claim->platform = $policy['platform'] ?? null;
            $claim->voucher_code = $policy['voucher_code'] ?? null;
            $claim->voucher_url = $policy['voucher_url'] ?? null;
            $claim->terms = $policy['terms'] ?? null;
            $claim->how_to_use = $policy['how_to_use'] ?? null;
        }
        // The reward's current photo (not a claim-time snapshot): no fallback stock image, so an
        // edit that removes the photo later is reflected here too, same as the live catalog.
        $claim->image_url = RewardImage::url($claim->image_path);
        unset($claim->policy_json, $claim->image_path);

        return $claim;
    }

    private function query(): Builder
    {
        return DB::table('reward_claims as c')->join('rewards as r', 'r.id', '=', 'c.reward_id')
            ->join('program_members as pm', 'pm.id', '=', 'c.program_member_id')
            ->join('users as u', 'u.id', '=', 'pm.user_id')->where('u.role', 'member');
    }
}
