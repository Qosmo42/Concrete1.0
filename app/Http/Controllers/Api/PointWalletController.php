<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ProgramMember;
use App\Support\AuditLog;
use App\Support\PointReversal;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class PointWalletController extends Controller
{
    public function reverse(Request $request, string $programMember, string $transaction): JsonResponse
    {
        $data = $request->validate(['reason' => ['required', 'string', 'max:1000']]);

        return DB::transaction(function () use ($request, $programMember, $transaction, $data): JsonResponse {
            $member = ProgramMember::query()->forKol()->where('public_id', $programMember)->lockForUpdate()->firstOrFail();
            $record = PointReversal::reverse($member, $transaction, $data['reason'], $request->user()->id);

            return response()->json(['data' => ['id' => $record->public_id, 'points_delta' => (int) $record->points_delta]]);
        }, 3);
    }

    public function memberShow(Request $request, string $membership): JsonResponse
    {
        return $this->wallet($request->user()->accessibleMembership($membership)->id);
    }

    public function adminShow(string $programMember): JsonResponse
    {
        $member = ProgramMember::query()->forKol()->where('public_id', $programMember)->firstOrFail();

        return $this->wallet($member->id);
    }

    public function adjust(Request $request, string $programMember): JsonResponse
    {
        abort_unless(config('hai.point_adjustments_enabled') === true, 503, 'The point correction policy is unavailable.');
        $data = $request->validate([
            'points_delta' => ['required', 'integer', 'between:-2147483647,2147483647', 'not_in:0'],
            'reason' => ['required', 'string', 'max:1000'],
            'idempotency_key' => ['required', 'alpha_dash:ascii', 'lowercase', 'max:128'],
        ]);

        return DB::transaction(function () use ($request, $programMember, $data): JsonResponse {
            $member = ProgramMember::query()->forKol()->where('public_id', $programMember)->lockForUpdate()->firstOrFail();
            $key = "manual-adjustment:{$member->id}:{$data['idempotency_key']}";
            abort_if($member->status === 'deleted', 409);
            $delta = (int) $data['points_delta'];
            $ledger = DB::table('point_transactions')->where('program_member_id', $member->id);
            $previous = (clone $ledger)->where('idempotency_key', $key)->first(['id', 'public_id', 'points_delta']);

            if ($previous) {
                $reason = DB::table('audit_logs')->where('action', 'point_transaction.adjusted')
                    ->where('entity_type', 'point_transaction')->where('entity_id', $previous->id)->value('reason');
                abort_unless((int) $previous->points_delta === $delta && $reason === $data['reason'], 409,
                    'The idempotency key already belongs to a different adjustment.');

                return response()->json(['data' => ['id' => $previous->public_id, 'points_delta' => (int) $previous->points_delta]]);
            }

            $balance = (int) $ledger->sum('points_delta');
            abort_if($balance + $delta < 0, 409, 'The adjustment would create a negative balance.');

            $publicId = (string) Str::uuid();
            $id = $ledger->insertGetId([
                'public_id' => $publicId,
                'program_member_id' => $member->id,
                'event_type' => 'manual_adjustment',
                'points_delta' => $delta,
                'ranking_eligible' => false,
                'idempotency_key' => $key,
                'created_at' => now(),
                'snapshot_json' => json_encode(['event' => 'manual_adjustment', 'points' => $delta, 'ranking_eligible' => false], JSON_THROW_ON_ERROR),
            ]);
            AuditLog::record($request->user()->id, 'point_transaction.adjusted', 'point_transaction', $id, $data['reason'],
                ['balance' => $balance], ['balance' => $balance + $delta, 'points_delta' => $delta]);

            return response()->json(['data' => ['id' => $publicId, 'points_delta' => $delta]], 201);
        });
    }

    private function wallet(int $membership): JsonResponse
    {
        $ledger = DB::table('point_transactions')->where('program_member_id', $membership);

        return response()->json([
            'balance' => (int) (clone $ledger)->sum('points_delta'),
            'transactions' => $ledger->orderByDesc('point_transactions.id')
                ->simplePaginate(25, ['public_id as id', 'event_type', 'points_delta', 'ranking_eligible', 'created_at'])
                ->through(function ($entry) {
                    $entry->points_delta = (int) $entry->points_delta;
                    $entry->ranking_eligible = (bool) $entry->ranking_eligible;

                    return $entry;
                }),
        ], 200, ['Cache-Control' => 'no-store']);
    }
}
