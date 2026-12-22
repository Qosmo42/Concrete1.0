<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\AuditLog;
use App\Support\PasswordPolicy;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Password;
use Illuminate\Validation\ValidationException;

class PasswordResetController extends Controller
{
    // Always the same message, whether or not the email exists: an attacker learns nothing either way.
    public function sendLink(Request $request): JsonResponse
    {
        $data = $request->validate(['email' => ['required', 'string', 'email', 'max:255']]);
        Password::broker()->sendResetLink(['email' => User::normalizeEmail($data['email'])]);

        return response()->json(['data' => ['message' => 'Jika email terdaftar, tautan atur ulang kata sandi telah dikirim.']]);
    }

    public function reset(Request $request): JsonResponse
    {
        $data = $request->validate([
            'token' => ['required', 'string', 'max:255'],
            'email' => ['required', 'string', 'email', 'max:255'],
            'password' => PasswordPolicy::rules(),
            'password_confirmation' => ['bail', 'required', 'string', 'same:password'],
        ], PasswordPolicy::messages());

        $status = Password::broker()->reset(
            ['email' => User::normalizeEmail($data['email']), 'token' => $data['token'],
                'password' => $data['password'], 'password_confirmation' => $data['password_confirmation']],
            function (User $user, string $password): void {
                DB::transaction(function () use ($user, $password): void {
                    $user->forceFill(['password' => $password, 'remember_token' => null,
                        'auth_version' => $user->auth_version + 1])->save();
                    DB::table('sessions')->where('user_id', $user->id)->delete();
                    AuditLog::record($user->id, 'account.password_reset', 'user', $user->id, 'Password reset via email link.', [], []);
                });
                event(new PasswordReset($user));
            }
        );

        if ($status !== Password::PASSWORD_RESET) {
            throw ValidationException::withMessages(['email' => ['Tautan reset tidak valid atau sudah kedaluwarsa. Minta tautan baru.']]);
        }

        return response()->json(['data' => ['message' => 'Kata sandi berhasil diperbarui. Silakan masuk.']]);
    }
}
