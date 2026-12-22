<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\AuditLog;
use App\Support\IndonesianPhone;
use App\Support\MemberConsent;
use App\Support\PasswordPolicy;
use App\Support\SelfRegistration;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;

class RegistrationController extends Controller
{
    public function context()
    {
        $policies = [];
        foreach (['program_terms', 'progress_data'] as $type) {
            $policies[$type] = MemberConsent::policy($type);
        }
        $cohort = SelfRegistration::cohort();

        return response()->json(['data' => ['program' => $cohort?->program->name,
            'start_date' => $cohort?->start_date, 'end_date' => $cohort?->end_date, 'policies' => $policies]]);
    }

    public function store(Request $request)
    {
        abort_if($request->user(), 409);
        abort_if(array_diff(array_keys($request->all()), ['name', 'email', 'phone', 'password', 'password_confirmation',
            'gender', 'initial_weight_kg', 'initial_height_cm', 'consents']), 422);
        $data = $request->validate(['name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'string', 'ascii', 'email', 'max:255'], 'phone' => ['required', 'string', 'max:32'],
            'password' => PasswordPolicy::rules(),
            'password_confirmation' => ['bail', 'required', 'string', 'same:password'],
            'gender' => ['required', 'string', 'in:male,female'],
            'initial_weight_kg' => ['required', 'numeric', 'decimal:0,2', 'between:20,350'],
            'initial_height_cm' => ['required', 'numeric', 'decimal:0,2', 'between:80,250'],
            'consents' => ['required', 'array:program_terms,progress_data'],
            'consents.program_terms' => ['required', 'array:version,accepted'],
            'consents.progress_data' => ['required', 'array:version,accepted'],
            'consents.program_terms.version' => ['required', 'string', 'max:255'],
            'consents.progress_data.version' => ['required', 'string', 'max:255'],
            'consents.program_terms.accepted' => ['required', 'accepted'],
            'consents.progress_data.accepted' => ['required', 'accepted']], PasswordPolicy::messages());
        $email = User::normalizeEmail($data['email']);
        $phone = IndonesianPhone::normalize($data['phone']);
        try {
            $user = DB::transaction(function () use ($data, $email, $phone): User {
                foreach ($data['consents'] as $type => $consent) {
                    abort_unless($consent['version'] === MemberConsent::policy($type)['version'], 409);
                }
                abort_if(User::query()->whereEmailIgnoringCase($email)->exists() || User::query()->where('phone_e164', $phone)->exists(), 409);
                $user = User::query()->create(['name' => $data['name'], 'email' => $email, 'password' => $data['password'], 'gender' => $data['gender']]);
                $user->forceFill(['role' => User::MEMBER, 'status' => 'active', 'phone' => $phone, 'phone_e164' => $phone])->save();
                DB::table('kol_registrations')->insert(['user_id' => $user->id, 'initial_weight_kg' => $data['initial_weight_kg'],
                    'initial_height_cm' => $data['initial_height_cm'], 'created_at' => now()]);
                foreach ($data['consents'] as $type => $consent) {
                    $version = $consent['version'];
                    DB::table('user_consents')->insert(['user_id' => $user->id, 'consent_type' => $type, 'policy_version' => $version, 'accepted_at' => now()]);
                    AuditLog::record($user->id, 'consent.accepted', 'user', $user->id, 'Registration consent.', [], ['type' => $type, 'version' => $version]);
                }
                SelfRegistration::enroll($user);
                AuditLog::record($user->id, 'account.self_registered', 'user', $user->id, 'KOL account registered.', [], []);

                return $user;
            }, 3);
        } catch (UniqueConstraintViolationException $exception) {
            if (User::query()->whereEmailIgnoringCase($email)->exists() || User::query()->where('phone_e164', $phone)->exists()) {
                abort(409);
            }

            throw $exception;
        }
        Auth::guard('web')->login($user->refresh());
        $request->session()->regenerate(true);
        $request->session()->regenerateToken();
        $request->session()->put('auth_version', $user->auth_version);
        $request->session()->forget(['registration_link_id', 'registration_receipt', 'account_grant']);

        return response()->json(['data' => ['status' => 'active', 'enrollment_status' => $user->programMemberships()->exists() ? 'enrolled' : 'no_active_program']], 201);
    }

    public function accountData(Request $request)
    {
        $request->validate(['format' => ['sometimes', 'in:csv']]);
        $registration = DB::table('kol_registrations')->where('user_id', $request->user()->id)->first();
        abort_unless($registration, 404);
        $data = ['initial_weight_kg' => $registration->initial_weight_kg === null ? null : number_format((float) $registration->initial_weight_kg, 2, '.', ''),
            'initial_height_cm' => $registration->initial_height_cm === null ? null : number_format((float) $registration->initial_height_cm, 2, '.', '')];

        if ($request->query('format') === 'csv') {
            return \App\Support\PersonalDataCsv::download(['initial_measurements' => [$data]], 'hai-data-pendaftaran-'.now()->format('Y-m-d').'.csv');
        }

        return response()->json(['data' => $data], 200, ['Cache-Control' => 'no-store']);
    }

    public function eraseAccountData(Request $request)
    {
        DB::transaction(function () use ($request): void {
            $user = User::query()->whereKey($request->user()->id)->lockForUpdate()->firstOrFail();
            DB::table('kol_registrations')->where('user_id', $user->id)->update(['initial_weight_kg' => null, 'initial_height_cm' => null]);
            AuditLog::record($user->id, 'registration.measurements_erased', 'user', $user->id, 'Owner erasure request.', [], []);
        }, 3);

        return response()->noContent();
    }

    public function measurements(Request $request, string $membership)
    {
        $member = $request->user()->accessibleMembership($membership);

        return response()->json(['data' => $member->only(['initial_weight_kg', 'initial_height_cm'])], 200, ['Cache-Control' => 'no-store']);
    }
}
