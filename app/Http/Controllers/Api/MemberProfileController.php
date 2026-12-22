<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\AccountActivation;
use App\Support\AuditLog;
use App\Support\IndonesianPhone;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\ValidationException;

class MemberProfileController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        $user = $request->user();

        return response()->json([
            'data' => ['id' => $user->public_id] + $user->only(['name', 'email', 'display_name', 'phone', 'gender', 'instagram_handle', 'tiktok_handle']),
        ], 200, ['Cache-Control' => 'no-store']);
    }

    public function update(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'display_name' => ['sometimes', 'nullable', 'string', 'max:255'],
            'phone' => ['sometimes', 'required', 'string', 'max:32'],
            'gender' => ['sometimes', 'required', 'string', 'in:male,female'],
            'instagram_handle' => ['sometimes', 'nullable', 'string', 'max:64'],
            'tiktok_handle' => ['sometimes', 'nullable', 'string', 'max:64'],
            'initial_weight_kg' => ['missing'],
            'initial_height_cm' => ['missing'],
        ], [
            'gender.string' => 'Pilih gender Male atau Female.',
            'gender.in' => 'Pilih gender Male atau Female.',
        ]);

        if (array_key_exists('gender', $validated) && ! Schema::hasColumn('users', 'gender')) {
            if ($validated['gender'] !== null) {
                throw ValidationException::withMessages(['gender' => ['Gender belum dapat disimpan. Pembaruan database diperlukan oleh pengelola sistem.']]);
            }
            unset($validated['gender']);
        }

        if (isset($validated['phone'])) {
            $validated['phone'] = IndonesianPhone::normalize($validated['phone']);
        }

        try {
            $user = DB::transaction(function () use ($request, $validated): User {
                $user = User::query()->whereKey($request->user()->id)->lockForUpdate()->firstOrFail();
                abort_unless($user->status === 'active', 403);
                $before = $user->only(array_keys($validated));
                if (isset($validated['phone'])) {
                    $phone = $validated['phone'];
                    if (User::query()->where('phone_e164', $phone)->where('id', '<>', $user->id)->exists()) {
                        throw ValidationException::withMessages(['phone' => ['Nomor HP sudah digunakan.']]);
                    }
                    if ($phone !== $user->phone_e164) {
                        $user->forceFill(['phone_e164' => $phone, 'phone_verified_at' => null,
                            'auth_version' => $user->auth_version + 1, 'remember_token' => null]);
                        AccountActivation::revoke($user->id);
                    }
                }
                $user->forceFill($validated)->save();
                AuditLog::record($user->id, 'account.profile_updated', 'user', $user->id, 'Member updated own profile.',
                    $before, $user->only(array_keys($validated)));

                return $user;
            }, 3);
        } catch (UniqueConstraintViolationException $exception) {
            if (isset($validated['phone']) && User::query()->where('phone_e164', $validated['phone'])
                ->where('id', '<>', $request->user()->id)->exists()) {
                throw ValidationException::withMessages(['phone' => ['Nomor HP sudah digunakan.']]);
            }
            throw $exception;
        }

        if ($user->wasChanged('phone_e164')) {
            $request->session()->regenerate(true);
            $request->session()->regenerateToken();
            $request->session()->put('auth_version', $user->auth_version);
        }
        $request->user()->refresh();

        return $this->show($request);
    }
}
