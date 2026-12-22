<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Support\PublicId;
use App\Support\VoucherLifecycle;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class VoucherController extends Controller
{
    private const FIELDS = ['v.public_id as id', 'c.public_id as reward_claim_id', 'pm.public_id as program_member_id',
        'r.name as reward_name', 'r.reward_type', 'v.code', 'v.status', 'v.issued_at', 'v.used_at', 'v.expires_at'];

    public function memberIndex(Request $request, string $membership): JsonResponse
    {
        $member = $request->user()->accessibleMembership($membership);

        return $this->listing($member->id);
    }

    public function memberShow(Request $request, string $membership, string $voucher): JsonResponse
    {
        $member = $request->user()->accessibleMembership($membership);

        return $this->detail($voucher, $member->id);
    }

    public function index(Request $request): JsonResponse
    {
        $filters = $request->validate(['program' => ['nullable', PublicId::RULE], 'q' => ['nullable', 'string', 'max:100'],
            'status' => ['nullable', 'in:available,used,expired']]);
        $search = trim((string) ($filters['q'] ?? ''));
        $like = '%'.addcslashes($search, '%_\\').'%';
        $query = $this->query()
            ->when($filters['program'] ?? null, fn ($query, $program) => $query->whereExists(fn ($sub) => $sub->selectRaw('1')
                ->from('programs as p')->whereColumn('p.id', 'pm.program_id')->where('p.public_id', $program)))
            ->when($search !== '', fn ($query) => $query->where(fn ($match) => $match->where('u.name', 'like', $like)
                ->orWhere('r.name', 'like', $like)->orWhere('v.code', 'like', strtoupper($like))))
            // "expired" is derived: an unused voucher past its date counts too (see VoucherLifecycle::effectiveStatus).
            ->when($filters['status'] ?? null, fn ($query, $state) => match ($state) {
                'used' => $query->where('v.status', 'used'),
                'expired' => $query->where(fn ($match) => $match->where('v.status', 'expired')
                    ->orWhere(fn ($open) => $open->where('v.status', 'available')->where('v.expires_at', '<=', now()))),
                default => $query->where('v.status', 'available')->where('v.expires_at', '>', now()),
            });

        return $this->listing(null, $query);
    }

    public function show(string $voucher): JsonResponse
    {
        return $this->detail($voucher);
    }

    public function verify(Request $request, string $voucher): JsonResponse
    {
        $data = $request->validate([
            'code' => ['required', 'string', 'size:32', 'regex:/\A[0-9A-F]{32}\z/'],
            'idempotency_key' => ['required', 'alpha_dash:ascii', 'lowercase', 'max:128'],
            'reason' => ['required', 'string', 'max:1000'],
        ]);
        $record = $this->query()->where('v.public_id', $voucher)->first(['v.code']);
        abort_unless($record && hash_equals($record->code, $data['code']), 404);
        VoucherLifecycle::useVoucher($request->user()->id, $voucher, $data['idempotency_key'], $data['reason']);

        return $this->detail($voucher);
    }

    private function listing(?int $member = null, ?Builder $query = null): JsonResponse
    {
        $results = ($query ?? $this->query())->when($member !== null, fn ($query) => $query->where('c.program_member_id', $member))
            ->orderByDesc('v.id')->simplePaginate(15, [...self::FIELDS, ...($query ? ['u.name as member_name'] : [])]);
        $results->through(function ($voucher) {
            $voucher->status = VoucherLifecycle::effectiveStatus($voucher);

            return $voucher;
        });

        return response()->json($results);
    }

    private function detail(string $voucher, ?int $member = null): JsonResponse
    {
        $record = $this->query()->where('v.public_id', $voucher)
            ->when($member !== null, fn ($query) => $query->where('c.program_member_id', $member))->firstOrFail(self::FIELDS);
        $record->status = VoucherLifecycle::effectiveStatus($record);

        return response()->json(['data' => $record]);
    }

    private function query(): Builder
    {
        return DB::table('issued_vouchers as v')->join('reward_claims as c', 'c.id', '=', 'v.reward_claim_id')
            ->join('rewards as r', 'r.id', '=', 'c.reward_id')
            ->join('program_members as pm', 'pm.id', '=', 'c.program_member_id')
            ->join('users as u', 'u.id', '=', 'pm.user_id')->where('u.role', 'member');
    }
}
