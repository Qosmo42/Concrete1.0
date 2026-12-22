<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\SelfRegistration;
use App\Support\PasswordPolicy;
use App\Support\AuditLog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class SessionController extends Controller
{
    public function csrfCookie(): Response
    {
        return response()->noContent(204, ['Cache-Control' => 'no-store']);
    }

    public function store(Request $request): JsonResponse
    {
        $credentials = $request->validate([
            'email' => ['required', 'string', 'email', 'max:255'],
            'password' => ['required', 'string', 'max:255'],
        ], [
            'email.required' => 'Masukkan email Anda.',
            'email.string' => 'Masukkan email yang valid.',
            'email.email' => 'Masukkan email yang valid.',
            'email.max' => 'Email maksimal 255 karakter.',
            'password.required' => 'Masukkan kata sandi Anda.',
            'password.string' => 'Masukkan kata sandi yang valid.',
            'password.max' => 'Kata sandi maksimal 255 karakter.',
        ]);

        $login = ['id' => User::loginIdForEmail($credentials['email']), 'password' => $credentials['password']];
        if (! Auth::guard('web')->attemptWhen($login, fn (User $user) => $user->canAccessHai())) {
            throw ValidationException::withMessages(['email' => ['Email atau kata sandi salah.']]);
        }
        $request->session()->forget(['account_grant', 'registration_link_id', 'registration_receipt']);
        $request->session()->regenerate(true);
        $request->session()->put('auth_version', $request->user('web')->auth_version);
        SelfRegistration::enroll($request->user('web'));

        return $this->show($request);
    }

    public function show(Request $request): JsonResponse
    {
        $user = $request->user('web');

        return response()->json([
            'data' => ['id' => $user->public_id] + $user->only(['name', 'email', 'role']),
        ], 200, ['Cache-Control' => 'no-store']);
    }

    public function updateAccount(Request $request): JsonResponse
    {
        abort_if(array_diff(array_keys($request->all()), ['name', 'email']), 422);
        $user = $request->user('web');
        $data = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'string', 'ascii', 'email', 'max:255', function ($attribute, $value, $fail) use ($user): void {
                if (User::query()->whereEmailIgnoringCase($value)->where('id', '!=', $user->id)->exists()) {
                    $fail('Email sudah digunakan.');
                }
            }],
        ]);
        $data['email'] = User::normalizeEmail($data['email']);
        DB::transaction(function () use ($user, $data): void {
            $before = $user->only(['name', 'email']);
            $user->forceFill($data)->save();
            AuditLog::record($user->id, 'account.profile_updated', 'user', $user->id, 'Admin updated own account.', $before, $user->only(['name', 'email']));
        });

        return $this->show($request);
    }

    public function updatePassword(Request $request): JsonResponse
    {
        abort_if(array_diff(array_keys($request->all()), ['current_password', 'password', 'password_confirmation']), 422);
        $data = $request->validate([
            'current_password' => ['bail', 'required', 'string', 'max:255', 'current_password:web'],
            'password' => PasswordPolicy::rules(),
            'password_confirmation' => ['bail', 'required', 'string', 'same:password'],
        ], [
            'current_password.required' => 'Masukkan kata sandi saat ini.',
            'current_password.string' => 'Masukkan kata sandi saat ini yang valid.',
            'current_password.max' => 'Kata sandi saat ini maksimal 255 karakter.',
            'current_password.current_password' => 'Kata sandi saat ini tidak sesuai.',
            'password.required' => 'Masukkan kata sandi baru.',
        ] + PasswordPolicy::messages());
        $user = $request->user('web');
        DB::transaction(function () use ($user, $data): void {
            $user->forceFill(['password' => $data['password'], 'remember_token' => null, 'auth_version' => $user->auth_version + 1])->save();
            AuditLog::record($user->id, 'account.password_updated', 'user', $user->id, 'Admin changed own password.', [], []);
        });
        $request->session()->regenerate(true);
        $request->session()->regenerateToken();
        $request->session()->put('auth_version', $user->auth_version);

        return $this->show($request);
    }

    public function destroy(Request $request): Response
    {
        Auth::guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->noContent(204, ['Cache-Control' => 'no-store']);
    }
}
