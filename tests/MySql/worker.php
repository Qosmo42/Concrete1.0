<?php

require __DIR__.'/bootstrap.php';

use App\Http\Controllers\Api\ActivationController;
use App\Http\Controllers\Api\MemberProgramController;
use App\Http\Controllers\Api\MissionSubmissionController;
use App\Http\Controllers\Api\PointRuleController;
use App\Http\Controllers\Api\PointWalletController;
use App\Http\Controllers\Api\ProgramMemberController;
use App\Http\Controllers\Api\RegistrationController;
use App\Http\Controllers\Api\TrackerController;
use App\Models\ProgramMember;
use App\Models\User;
use App\Support\AccountActivation;
use App\Support\InAppNotification;
use App\Support\ReferralWorkflow;
use App\Support\RewardRedemption;
use App\Support\SelfRegistration;
use App\Support\VoucherLifecycle;
use Illuminate\Database\QueryException;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Tests\MySql\Application;
use Tests\MySql\Isolation;
use Tests\MySql\PhaseTwoTestCase;

try {
    $settings = Isolation::settings();
    $path = str_replace('\\', '/', $argv[1] ?? '');
    if (! preg_match('~^'.preg_quote($settings['run'], '~').'/race-[a-f0-9]{16}/worker-[01]\.json$~D', $path)) {
        throw new RuntimeException('Invalid isolated worker job path.');
    }
    Isolation::verifyPath($path);
    $job = json_decode(file_get_contents($path), true, 32, JSON_THROW_ON_ERROR);
    Application::boot();
    Carbon::setTestNow($job['now']);
    config(PhaseTwoTestCase::policy());
    file_put_contents($path.'.ready', (string) DB::selectOne('SELECT CONNECTION_ID() AS id')->id);
    $deadline = microtime(true) + 20;
    while (! is_file(dirname($path).'/go')) {
        if (microtime(true) > $deadline) {
            throw new RuntimeException('Isolated worker barrier timed out.');
        }
        usleep(10000);
    }

    try {
        if ($job['operation'] === 'register') {
            [$cohort, $payload] = $job['arguments'];
            config(['hai.registration' => $cohort]);
            if (isset($job['arguments'][2])) {
                $barrier = $job['arguments'][2];
                DB::connection()->beforeExecuting(function (string $sql) use ($barrier): void {
                    if (str_starts_with(strtolower($sql), 'insert into `users`')) {
                        DB::table('programs')->where('id', $barrier)->lockForUpdate()->first();
                    }
                });
            }
            $request = Request::create('/api/registration', 'POST', $payload);
            $request->setLaravelSession(app('session')->driver());
            $response = app(RegistrationController::class)->store($request);
            echo json_encode(['status' => $response->getStatusCode()], JSON_THROW_ON_ERROR);
            exit(0);
        }
        if ($job['operation'] === 'enrollRegistration') {
            [$user, $cohort] = $job['arguments'];
            config(['hai.registration' => $cohort]);
            SelfRegistration::enroll(User::query()->findOrFail($user));
            echo json_encode(['status' => 204], JSON_THROW_ON_ERROR);
            exit(0);
        }
        if (in_array($job['operation'], ['checkin', 'missionReview', 'pointReversal', 'trackerWeight', 'pointRule'], true)) {
            [$actorId, $resource, $payload] = $job['arguments'];
            $request = Request::create('/api/isolated-service', 'POST', $payload);
            $request->setUserResolver(fn () => User::query()->findOrFail($actorId));
            config(['hai.checkins_enabled' => true]);
            $response = match ($job['operation']) {
                'checkin' => app(MemberProgramController::class)->checkin($request, $resource),
                'missionReview' => app(MissionSubmissionController::class)->review($request, $resource, $payload['submission']),
                'pointReversal' => app(PointWalletController::class)->reverse($request, $resource, $payload['transaction']),
                'trackerWeight' => app(TrackerController::class)->storeWeight($request, $resource),
                'pointRule' => app(PointRuleController::class)->store($request),
            };
            echo json_encode(['status' => $response->getStatusCode()], JSON_THROW_ON_ERROR);
            exit(0);
        }
        if ($job['operation'] === 'completeActivation') {
            $request = Request::create('/api/activation/completion', 'POST', ['name' => 'Concurrent KOL',
                'password' => 'SyntheticPassword123!', 'password_confirmation' => 'SyntheticPassword123!',
                'consents' => ['program_terms' => 'mysql-v1']]);
            $request->setLaravelSession(app('session')->driver());
            $request->session()->put('account_grant', $job['arguments'][0]);
            $response = app(ActivationController::class)->complete($request);
            echo json_encode(['status' => $response->getStatusCode()], JSON_THROW_ON_ERROR);
            exit(0);
        }
        if ($job['operation'] === 'inviteActivation') {
            [$membership, $actor] = $job['arguments'];
            AccountActivation::invite(ProgramMember::query()->findOrFail($membership), $actor, 'Concurrent invitation');
            echo json_encode(['status' => 201], JSON_THROW_ON_ERROR);
            exit(0);
        }
        if ($job['operation'] === 'revokeActivation') {
            [$membership, $actor] = $job['arguments'];
            $request = Request::create('/api/isolated-service', 'DELETE', ['reason' => 'Concurrent revocation']);
            $request->setUserResolver(fn () => User::query()->findOrFail($actor));
            $response = app(ActivationController::class)->revoke($request, $membership);
            echo json_encode(['status' => $response->getStatusCode()], JSON_THROW_ON_ERROR);
            exit(0);
        }
        if ($job['operation'] === 'activate') {
            [$actorId, $membership, $reason] = $job['arguments'];
            $request = Request::create('/api/admin/program-members/'.$membership.'/activation', 'PATCH', ['reason' => $reason]);
            $request->setUserResolver(fn () => User::query()->findOrFail($actorId));
            $response = app(ProgramMemberController::class)->activate($request, $membership);
            echo json_encode(['status' => $response->getStatusCode()], JSON_THROW_ON_ERROR);
            exit(0);
        }

        $result = match ($job['operation']) {
            'claim' => RewardRedemption::claim(...$job['arguments']),
            'transition' => RewardRedemption::transition(...$job['arguments']),
            'useVoucher' => VoucherLifecycle::useVoucher(...$job['arguments']),
            'referralReview' => ReferralWorkflow::review(...$job['arguments']),
            'referralSubmit' => ReferralWorkflow::submit(...$job['arguments']),
            'notify' => InAppNotification::send(...$job['arguments']),
            default => throw new RuntimeException('Unknown isolated worker operation.'),
        };
        $record = is_array($result) ? $result['record'] : $result;
        echo json_encode(['status' => 200, 'id' => $record?->public_id, 'state' => $record?->status,
            'created' => is_array($result) ? $result['created'] : null], JSON_THROW_ON_ERROR);
    } catch (HttpExceptionInterface $exception) {
        echo json_encode(['status' => $exception->getStatusCode()], JSON_THROW_ON_ERROR);
    } catch (QueryException $exception) {
        echo json_encode(['status' => 500, 'sqlstate' => $exception->errorInfo[0] ?? null], JSON_THROW_ON_ERROR);
    }
} catch (Throwable $exception) {
    fwrite(STDERR, 'Isolated worker failed: '.$exception::class.PHP_EOL);
    exit(1);
}
