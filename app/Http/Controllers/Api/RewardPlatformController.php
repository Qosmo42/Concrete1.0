<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\AuditLog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * The admin-managed catalog of marketplaces a platform voucher can target (Shopee, TikTok Shop,
 * and anything added later, e.g. Kimaya), backing the Platform field's searchable dropdown on the
 * reward form. rewards.platform stores the slug but carries no foreign key to this table, so
 * renaming or retiring a platform here never touches existing reward/claim rows.
 */
class RewardPlatformController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $filters = $request->validate(['q' => ['sometimes', 'nullable', 'string', 'max:100']]);

        return response()->json(['data' => DB::table('reward_platforms')
            ->when($filters['q'] ?? null, fn ($query, $q) => $query->where('name', 'like', '%'.str_replace(['%', '_'], ['\\%', '\\_'], $q).'%'))
            ->orderBy('name')->get(['name', 'slug'])], 200, ['Cache-Control' => 'no-store']);
    }

    public function store(Request $request): JsonResponse
    {
        // max:32 (not the name column's own 100) guarantees the derived slug fits rewards.platform's
        // varchar(32): replacing runs of non [a-z0-9] with a single "_" only ever shortens a string.
        $data = $request->validate(['name' => ['required', 'string', 'max:32'], 'reason' => ['sometimes', 'nullable', 'string', 'max:1000']]);
        $name = trim($data['name']);
        $slug = Str::of($name)->lower()->replaceMatches('/[^a-z0-9]+/', '_')->trim('_')->value();
        abort_if($slug === '', 422);

        return DB::transaction(function () use ($request, $name, $slug): JsonResponse {
            // All writers serialize on the first staff account (same trick as point_rules), so two
            // admins naming the same platform at once can't both pass the duplicate check below.
            User::query()->where('role', User::OPERATIONAL_ADMIN)->orderBy('id')->lockForUpdate()->firstOrFail();
            $duplicate = DB::table('reward_platforms')->where('slug', $slug)
                ->orWhereRaw('LOWER(name) = ?', [mb_strtolower($name)])->exists();
            if ($duplicate) {
                throw ValidationException::withMessages(['name' => 'Platform ini sudah ada.']);
            }
            $id = DB::table('reward_platforms')->insertGetId(['name' => $name, 'slug' => $slug, 'created_at' => now(), 'updated_at' => now()]);
            AuditLog::record($request->user()->id, 'reward_platform.created', 'reward_platform', $id,
                $data['reason'] ?? 'Platform baru ditambahkan oleh admin.', [], ['name' => $name, 'slug' => $slug]);

            return response()->json(['data' => ['name' => $name, 'slug' => $slug]], 201);
        }, 3);
    }

    /**
     * rewards.platform carries no foreign key to this table (see class docblock), so deleting a
     * platform can never corrupt an existing reward row - it only retires the name from the picker.
     * Still refused while an active (unarchived) voucher targets it, so an admin can't accidentally
     * break the ability to edit a live voucher.
     */
    public function destroy(Request $request, string $platform): Response
    {
        $data = $request->validate(['reason' => ['sometimes', 'nullable', 'string', 'max:1000']]);
        DB::transaction(function () use ($request, $platform, $data): void {
            $record = DB::table('reward_platforms')->where('slug', $platform)->lockForUpdate()->first();
            abort_if($record === null, 404);
            abort_if(DB::table('rewards')->where('platform', $platform)->whereNull('archived_at')->exists(),
                409, 'Platform masih dipakai oleh voucher aktif.');
            DB::table('reward_platforms')->where('id', $record->id)->delete();
            AuditLog::record($request->user()->id, 'reward_platform.deleted', 'reward_platform', $record->id,
                $data['reason'] ?? 'Platform dihapus oleh admin.', ['name' => $record->name, 'slug' => $record->slug], []);
        }, 3);

        return response()->noContent();
    }
}
