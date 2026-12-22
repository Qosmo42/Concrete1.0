<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ProgramMember;
use App\Models\User;
use App\Support\AuditLog;
use App\Support\MemberConsent;
use App\Support\SelfRegistration;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;

class MemberConsentController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $policies = collect(config('hai.policies'))
            ->only(['program_terms', 'progress_data'])
            ->filter(fn (array $policy) => filled($policy['version']) && filled($policy['url']))
            ->map(fn (array $policy, string $type) => [
                'type' => $type,
                'version' => $policy['version'],
                'url' => $policy['url'],
                'document' => MemberConsent::policy($type)['document'],
                'accepted' => MemberConsent::accepted($request->user(), $type, $policy['version']),
            ])->values();

        return response()->json(['data' => $policies], 200, ['Cache-Control' => 'no-store']);
    }

    public function store(Request $request, string $type): Response
    {
        $policy = MemberConsent::policy($type);
        $data = $request->validate([
            'version' => ['required', 'string', 'max:255'],
            'accepted' => ['required', 'accepted'],
        ]);

        abort_unless($data['version'] === $policy['version'], 409, 'The policy version has changed.');

        DB::transaction(function () use ($data, $request, $type): void {
            $pending = ProgramMember::query()->where('user_id', $request->user()->id)->whereNotNull('self_registered_at')
                ->where('status', 'approved')->orderBy('id')->lockForUpdate()->get();
            $user = User::query()->lockForUpdate()->findOrFail($request->user()->id);
            abort_unless($user->status === 'active', 403);

            if (! MemberConsent::accepted($user, $type, $data['version'])) {
                DB::table('user_consents')->insert([
                    'user_id' => $user->id,
                    'consent_type' => $type,
                    'policy_version' => $data['version'],
                    'accepted_at' => now(),
                ]);
                AuditLog::record($user->id, 'consent.accepted', 'user', $user->id, 'Member consent.', [], ['type' => $type, 'version' => $data['version']]);
            }
            foreach ($pending as $member) {
                SelfRegistration::complete($member);
            }
        }, 3);

        return response()->noContent();
    }

    public function withdraw(Request $request, string $type): Response
    {
        DB::transaction(function () use ($request, $type): void {
            $user = User::query()->lockForUpdate()->findOrFail($request->user()->id);
            abort_unless($user->status === 'active', 403);
            DB::table('user_consents')->where('user_id', $user->id)
                ->where('consent_type', $type)->whereNull('withdrawn_at')
                ->update(['withdrawn_at' => now()]);
            AuditLog::record($user->id, 'consent.withdrawn', 'user', $user->id, 'Member withdrew consent.', [], ['type' => $type]);
        });

        return response()->noContent();
    }
}
