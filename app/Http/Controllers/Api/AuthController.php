<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Distributor;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;

class AuthController extends Controller
{
    public function health(): JsonResponse
    {
        return response()->json([
            'ok' => true,
            'service' => 'Bee2Bix Core REST API',
            'version' => '1.0.0',
            'timestamp' => now()->toIso8601String(),
        ]);
    }

    public function login(Request $request): JsonResponse
    {
        $credentials = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
            'device_name' => ['nullable', 'string', 'max:100'],
        ]);

        $user = User::where('email', strtolower(trim($credentials['email'])))->first();

        if (! $user || ! Hash::check($credentials['password'], $user->password)) {
            return response()->json([
                'ok' => false,
                'message' => 'Invalid email or password.',
            ], 401);
        }

        if (! $user->is_active) {
            return response()->json([
                'ok' => false,
                'message' => 'This account is currently inactive. Please contact Bee2Bix support.',
            ], 403);
        }

        if ($user->isDistributor()) {
            $distributor = $user->distributor;
            $blockReason = self::distributorAccessBlockReason($distributor);
            if ($blockReason !== null) {
                return response()->json(['ok' => false, 'message' => $blockReason], 403);
            }
        }

        if ($user->isSalesRep()) {
            $rep = $user->salesRep;
            if (! $rep || ! $rep->is_active) {
                return response()->json([
                    'ok' => false,
                    'message' => 'Your sales representative account is currently inactive. Please contact your distributor.',
                ], 403);
            }

            $blockReason = self::distributorAccessBlockReason($rep->distributor);
            if ($blockReason !== null) {
                return response()->json(['ok' => false, 'message' => $blockReason], 403);
            }
        }

        $token = $user->createToken($credentials['device_name'] ?? 'bee2bix-mobile')->plainTextToken;

        return response()->json([
            'ok' => true,
            'message' => 'Authenticated successfully.',
            'token' => $token,
            'token_type' => 'Bearer',
            'user' => $this->formatUser($user),
        ]);
    }

    public function me(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        return response()->json([
            'ok' => true,
            'user' => $this->formatUser($user),
        ]);
    }

    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()?->delete();

        return response()->json([
            'ok' => true,
            'message' => 'Logged out from current device successfully.',
        ]);
    }

    public function logoutAll(Request $request): JsonResponse
    {
        $revoked = $request->user()->tokens()->delete();

        return response()->json([
            'ok' => true,
            'message' => 'Revoked all active device sessions.',
            'revoked_tokens' => $revoked,
        ]);
    }

    public function changePassword(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        $validated = $request->validate([
            'current_password' => ['required', 'string'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ]);

        if (! Hash::check($validated['current_password'], $user->password)) {
            return response()->json([
                'ok' => false,
                'message' => 'Current password is incorrect.',
            ], 422);
        }

        $user->update([
            'password' => Hash::make($validated['password']),
        ]);

        return response()->json([
            'ok' => true,
            'message' => 'Password updated successfully.',
        ]);
    }

    public static function distributorAccessBlockReason(?Distributor $distributor): ?string
    {
        if (! $distributor) {
            return 'No distributor profile is linked to this account. Please contact Bee2Bix administration.';
        }

        if ($distributor->status !== Distributor::STATUS_ACTIVE) {
            return 'Your distributor account is currently ' . $distributor->status . '. Please contact Bee2Bix administration.';
        }

        if (in_array($distributor->subscription_status, [Distributor::SUBSCRIPTION_SUSPENDED, Distributor::SUBSCRIPTION_EXPIRED], true)) {
            return 'Your distributor subscription is ' . $distributor->subscription_status . '. Please renew or contact Bee2Bix administration.';
        }

        if ($distributor->subscription_expires_at && $distributor->subscription_expires_at->copy()->endOfDay()->isPast()) {
            return 'Your distributor subscription expired on ' . $distributor->subscription_expires_at->format('M d, Y') . '. Please contact Bee2Bix administration to renew.';
        }

        return null;
    }

    private function formatUser(User $user): array
    {
        $distributor = $user->isDistributor()
            ? $user->distributor
            : ($user->isSalesRep() ? $user->salesRep?->distributor : null);

        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'role' => $user->role,
            'phone' => $user->phone,
            'is_active' => (bool) $user->is_active,
            'distributor_id' => $distributor?->id,
            'distributor_name' => $distributor?->business_name,
            'sales_rep_id' => $user->isSalesRep() ? $user->salesRep?->id : null,
            'sales_rep_id_no' => $user->isSalesRep() ? $user->salesRep?->id_no : null,
        ];
    }
}
