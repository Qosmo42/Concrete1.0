<?php

use App\Http\Controllers\Api\ActivationController;
use App\Http\Controllers\Api\AgreementController;
use App\Http\Controllers\Api\InAppNotificationController;
use App\Http\Controllers\Api\LeaderboardController;
use App\Http\Controllers\Api\MemberConsentController;
use App\Http\Controllers\Api\MemberProfileController;
use App\Http\Controllers\Api\MemberProgramController;
use App\Http\Controllers\Api\MessageDeliveryController;
use App\Http\Controllers\Api\MissionSubmissionController;
use App\Http\Controllers\Api\OperationalMissionController;
use App\Http\Controllers\Api\ParticipationController;
use App\Http\Controllers\Api\PasswordResetController;
use App\Http\Controllers\Api\PointRuleController;
use App\Http\Controllers\Api\PointWalletController;
use App\Http\Controllers\Api\PrivacyController;
use App\Http\Controllers\Api\ProgramMemberController;
use App\Http\Controllers\Api\ReferralController;
use App\Http\Controllers\Api\RegistrationController;
use App\Http\Controllers\Api\RewardClaimController;
use App\Http\Controllers\Api\RewardController;
use App\Http\Controllers\Api\RewardPlatformController;
use App\Http\Controllers\Api\SessionController;
use App\Http\Controllers\Api\TrackerController;
use App\Http\Controllers\Api\VoucherController;
use App\Http\Middleware\ApiSessionSecurity;
use App\Http\Middleware\RequireEnrollmentReady;
use App\Http\Middleware\RequireMemberConsent;
use App\Http\Middleware\RequirePhaseTwo;
use App\Support\PublicId;
use Illuminate\Support\Facades\Route;

$publicIds = array_fill_keys(['membership', 'programMember', 'program', 'photo', 'assignment', 'asset', 'mission', 'submission', 'reward', 'claim', 'voucher', 'referral', 'notification', 'rule', 'transaction', 'entry', 'privacy', 'agreement', 'account', 'registrationLink'], PublicId::PATTERN);

Route::middleware(['web', ApiSessionSecurity::class])->where($publicIds)->group(function (): void {
    Route::get('/csrf-cookie', [SessionController::class, 'csrfCookie'])->middleware('throttle:hai-csrf');
    Route::post('/login', [SessionController::class, 'store'])->middleware('throttle:hai-login');
    Route::post('/forgot-password', [PasswordResetController::class, 'sendLink'])->middleware('throttle:hai-login');
    Route::post('/reset-password', [PasswordResetController::class, 'reset'])->middleware('throttle:hai-login');
    Route::middleware(['throttle:hai-api', 'throttle:hai-registration'])->group(function (): void {
        Route::get('/registration/context', [RegistrationController::class, 'context']);
        Route::post('/registration', [RegistrationController::class, 'store']);
    });
    Route::middleware('throttle:hai-api')->group(function (): void {
        Route::post('/activation/session', [ActivationController::class, 'start'])->middleware('throttle:hai-activation');
        Route::get('/activation/policies', [ActivationController::class, 'policies']);
        Route::get('/activation/agreements', [ActivationController::class, 'agreements']);
        Route::get('/activation/agreements/{agreement}/download', [ActivationController::class, 'agreementDownload']);
        Route::post('/activation/completion', [ActivationController::class, 'complete'])->middleware('throttle:hai-activation');
    });

    Route::middleware(['auth:web', 'throttle:hai-api'])->group(function (): void {
        Route::delete('/session', [SessionController::class, 'destroy']);
        Route::get('/me', [SessionController::class, 'show'])->middleware('can:access-hai');
        Route::patch('/admin/account', [SessionController::class, 'updateAccount'])->middleware('can:manage-program-members');
        Route::patch('/admin/account/password', [SessionController::class, 'updatePassword'])->middleware(['can:manage-program-members', 'throttle:hai-login']);
        Route::get('/member/registration', [RegistrationController::class, 'accountData'])->middleware('can:access-own-privacy');
        Route::delete('/member/registration', [RegistrationController::class, 'eraseAccountData'])->middleware('can:access-own-privacy');
        Route::get('/member/message-deliveries', [MessageDeliveryController::class, 'index'])->middleware('can:access-own-privacy');
        Route::prefix('member/programs/{membership}')->middleware('can:access-own-privacy')->group(function (): void {
            Route::get('/privacy-requests', [PrivacyController::class, 'index']);
            Route::post('/privacy-requests', [PrivacyController::class, 'store']);
            Route::get('/privacy-requests/{privacy}/export', [PrivacyController::class, 'export']);
            Route::get('/privacy-requests/{privacy}/photos/{photo}', [PrivacyController::class, 'exportPhoto']);
            Route::delete('/{kind}/{entry}', [PrivacyController::class, 'destroy'])->whereIn('kind', ['weights', 'activities', 'photos']);
        });

        Route::prefix('member')->middleware('can:access-member')->group(function (): void {
            Route::get('/profile', [MemberProfileController::class, 'show']);
            Route::patch('/profile', [MemberProfileController::class, 'update']);
            Route::get('/consents', [MemberConsentController::class, 'index']);
            Route::post('/consents/{type}', [MemberConsentController::class, 'store'])
                ->whereIn('type', ['program_terms', 'progress_data']);
            Route::delete('/consents/{type}', [MemberConsentController::class, 'withdraw'])->whereIn('type', ['program_terms', 'progress_data']);
            Route::get('/programs', [MemberProgramController::class, 'index']);

            Route::prefix('programs/{membership}')
                ->middleware([RequireMemberConsent::class . ':program_terms', RequireEnrollmentReady::class])->group(function (): void {
                    Route::get('/home', [MemberProgramController::class, 'home']);
                    Route::post('/checkins', [MemberProgramController::class, 'checkin']);
                    Route::get('/agreements', [MemberProgramController::class, 'agreements']);
                    Route::get('/agreements/{agreement}/download', [AgreementController::class, 'download']);
                    Route::post('/agreements/{agreement}/acceptance', [AgreementController::class, 'accept']);
                    Route::get('/wallet', [PointWalletController::class, 'memberShow']);
                    Route::get('/leaderboard', [LeaderboardController::class, 'memberShow']);
                    Route::get('/rewards', [RewardController::class, 'memberIndex'])->middleware(RequirePhaseTwo::class . ':rewards');
                    Route::get('/rewards/{reward}', [RewardController::class, 'memberShow'])->middleware(RequirePhaseTwo::class . ':rewards');
                    Route::middleware(RequirePhaseTwo::class . ':redemptions')->group(function (): void {
                        Route::get('/reward-claims', [RewardClaimController::class, 'memberIndex']);
                        Route::get('/reward-claims/{claim}', [RewardClaimController::class, 'memberShow']);
                        Route::post('/reward-claims', [RewardClaimController::class, 'store'])->middleware('throttle:hai-phase2-writes');
                        Route::post('/reward-claims/{claim}/cancellation', [RewardClaimController::class, 'cancel'])->middleware('throttle:hai-phase2-writes');
                    });
                    Route::middleware(RequirePhaseTwo::class . ':vouchers')->group(function (): void {
                        Route::get('/vouchers', [VoucherController::class, 'memberIndex']);
                        Route::get('/vouchers/{voucher}', [VoucherController::class, 'memberShow']);
                    });
                    Route::middleware(RequirePhaseTwo::class . ':referrals')->group(function (): void {
                        Route::post('/referral-code', [ReferralController::class, 'code'])->middleware('throttle:hai-phase2-writes');
                        Route::get('/referrals', [ReferralController::class, 'memberIndex']);
                        Route::get('/referrals/{referral}', [ReferralController::class, 'memberShow']);
                        Route::post('/referrals', [ReferralController::class, 'store'])->middleware('throttle:hai-phase2-writes');
                        Route::post('/referrals/{referral}/resubmission', [ReferralController::class, 'resubmit'])->middleware('throttle:hai-phase2-writes');
                    });
                    Route::middleware(RequirePhaseTwo::class . ':notifications')->group(function (): void {
                        Route::get('/notifications', [InAppNotificationController::class, 'index']);
                        Route::patch('/notifications/read-all', [InAppNotificationController::class, 'readAll'])->middleware('throttle:hai-phase2-writes');
                        Route::patch('/notifications/{notification}', [InAppNotificationController::class, 'update'])->middleware('throttle:hai-phase2-writes');
                        Route::get('/notification-preferences', [InAppNotificationController::class, 'preferences']);
                        Route::patch('/notification-preferences', [InAppNotificationController::class, 'updatePreferences'])->middleware('throttle:hai-phase2-writes');
                    });

                    Route::middleware(RequireMemberConsent::class . ':progress_data')->group(function (): void {
                        Route::get('/initial-measurements', [RegistrationController::class, 'measurements']);
                        Route::patch('/{kind}/{entry}', [PrivacyController::class, 'update'])->whereIn('kind', ['weights', 'activities', 'photos']);
                        Route::get('/weights', [TrackerController::class, 'weights']);
                        Route::post('/weights', [TrackerController::class, 'storeWeight']);
                        Route::get('/activities', [TrackerController::class, 'activities']);
                        Route::post('/activities', [TrackerController::class, 'storeActivity']);
                        Route::get('/photos', [TrackerController::class, 'photos']);
                        Route::post('/photos', [TrackerController::class, 'storePhoto'])->middleware('throttle:hai-uploads');
                        Route::get('/photos/{photo}/download', [TrackerController::class, 'download'])->middleware('signed')->name('member.progress-photos.download');
                    });

                    Route::get('/mission-assignments', [MissionSubmissionController::class, 'memberIndex']);
                    Route::get('/mission-assignments/{assignment}', [MissionSubmissionController::class, 'memberShow']);
                    Route::post('/mission-assignments/{assignment}/submissions', [MissionSubmissionController::class, 'store'])->middleware('throttle:hai-uploads');
                    Route::get('/mission-assignments/{assignment}/assets/{asset}', [MissionSubmissionController::class, 'memberDownload'])->middleware('signed')->name('member.mission-assets.download');
                });
        });

        Route::prefix('admin')->middleware('can:manage-program-members')->group(function (): void {
            Route::get('/message-deliveries', [MessageDeliveryController::class, 'index']);
            Route::get('/point-rules', [PointRuleController::class, 'index']);
            Route::post('/point-rules', [PointRuleController::class, 'store']);
            Route::put('/point-rules/{rule}', [PointRuleController::class, 'update']);
            Route::delete('/point-rules/{rule}', [PointRuleController::class, 'destroy']);
            Route::patch('/member-accounts/{account}', [ProgramMemberController::class, 'updateAccount']);
            Route::get('/kol-accounts', [ProgramMemberController::class, 'accounts']);
            Route::patch('/kol-accounts/{account}/status', [ProgramMemberController::class, 'setAccountStatus']);
            Route::patch('/program-members/{programMember}', [ProgramMemberController::class, 'update']);
            Route::post('/program-members/{programMember}/transitions', [ProgramMemberController::class, 'transition']);
            Route::post('/program-members/{programMember}/invitations', [ActivationController::class, 'invite'])->middleware('throttle:hai-invitations');
            Route::delete('/program-members/{programMember}/invitations', [ActivationController::class, 'revoke'])->middleware('throttle:hai-invitations');
            Route::post('/program-members/{programMember}/agreements', [AgreementController::class, 'store'])->middleware('throttle:hai-uploads');
            Route::post('/program-members/{programMember}/point-transactions/{transaction}/reversal', [PointWalletController::class, 'reverse']);
            Route::post('/program-members/{programMember}/password-reset', [ProgramMemberController::class, 'resetPassword'])->middleware('throttle:hai-login');
            Route::post('/mission-assignments/{assignment}/cancellation', [OperationalMissionController::class, 'cancel']);
            Route::middleware(RequirePhaseTwo::class . ':referrals')->group(function (): void {
                Route::get('/referrals', [ReferralController::class, 'index']);
                Route::get('/referrals/{referral}', [ReferralController::class, 'show']);
                Route::get('/referrals/{referral}/candidate', [ReferralController::class, 'candidate']);
                Route::post('/referrals/{referral}/review', [ReferralController::class, 'review'])->middleware('throttle:hai-phase2-writes');
            });
            Route::middleware(RequirePhaseTwo::class . ':vouchers')->group(function (): void {
                Route::get('/vouchers', [VoucherController::class, 'index']);
                Route::get('/vouchers/{voucher}', [VoucherController::class, 'show']);
                Route::post('/vouchers/{voucher}/verification', [VoucherController::class, 'verify'])->middleware('throttle:hai-phase2-writes');
            });
            Route::middleware(RequirePhaseTwo::class . ':redemptions')->group(function (): void {
                Route::get('/reward-claims', [RewardClaimController::class, 'index']);
                Route::get('/reward-claims/{claim}', [RewardClaimController::class, 'show']);
                Route::post('/reward-claims/{claim}/transitions', [RewardClaimController::class, 'transition'])->middleware('throttle:hai-phase2-writes');
            });
            Route::middleware(RequirePhaseTwo::class . ':rewards')->group(function (): void {
                Route::get('/rewards', [RewardController::class, 'index']);
                Route::post('/rewards', [RewardController::class, 'store'])->middleware('throttle:hai-phase2-writes');
                Route::get('/rewards/{reward}', [RewardController::class, 'show']);
                Route::put('/rewards/{reward}', [RewardController::class, 'update'])->middleware('throttle:hai-phase2-writes');
                Route::delete('/rewards/{reward}', [RewardController::class, 'destroy'])->middleware('throttle:hai-phase2-writes');
                Route::post('/rewards/{reward}/restoration', [RewardController::class, 'restore'])->middleware('throttle:hai-phase2-writes');
                Route::delete('/rewards/{reward}/permanent', [RewardController::class, 'forceDestroy'])->middleware('throttle:hai-phase2-writes');
                Route::get('/reward-platforms', [RewardPlatformController::class, 'index']);
                Route::post('/reward-platforms', [RewardPlatformController::class, 'store'])->middleware('throttle:hai-phase2-writes');
                Route::delete('/reward-platforms/{platform}', [RewardPlatformController::class, 'destroy'])->middleware('throttle:hai-phase2-writes');
            });
            Route::get('/programs', [ProgramMemberController::class, 'programs']);
            Route::post('/programs', [ProgramMemberController::class, 'storeProgram']);
            Route::patch('/programs/{program}', [ProgramMemberController::class, 'updateProgram']);
            Route::get('/program-members', [ProgramMemberController::class, 'index']);
            Route::post('/program-members', [ProgramMemberController::class, 'store']);
            Route::patch('/program-members/{programMember}/approval', [ProgramMemberController::class, 'approve']);
            Route::patch('/program-members/{programMember}/activation', [ProgramMemberController::class, 'activate']);
            Route::get('/program-members/{programMember}/wallet', [PointWalletController::class, 'adminShow']);
            Route::get('/program-members/{programMember}/checkins', [ParticipationController::class, 'checkins']);
            Route::post('/program-members/{programMember}/point-adjustments', [PointWalletController::class, 'adjust']);

            Route::get('/programs/{program}/dashboard', [ParticipationController::class, 'dashboard']);
            Route::get('/programs/{program}/participation', [ParticipationController::class, 'index']);
            Route::get('/programs/{program}/participation/export', [ParticipationController::class, 'export']);
            Route::get('/programs/{program}/leaderboard', [LeaderboardController::class, 'adminShow']);

            Route::get('/missions', [OperationalMissionController::class, 'index']);
            Route::post('/missions', [OperationalMissionController::class, 'store']);
            Route::put('/missions/{mission}', [OperationalMissionController::class, 'update']);
            Route::delete('/missions/{mission}', [OperationalMissionController::class, 'destroy']);
            Route::post('/missions/{mission}/activation', [OperationalMissionController::class, 'activation']);
            Route::get('/missions/{mission}/assignments', [OperationalMissionController::class, 'assignments']);
            Route::get('/mission-submissions', [MissionSubmissionController::class, 'adminIndex']);
            Route::get('/mission-submissions/pending-count', [MissionSubmissionController::class, 'pendingCount']);
            Route::get('/mission-assignments/{assignment}', [MissionSubmissionController::class, 'adminShow']);
            Route::post('/mission-assignments/{assignment}/submissions/{submission}/review', [MissionSubmissionController::class, 'review']);
            Route::get('/mission-assignments/{assignment}/assets/{asset}', [MissionSubmissionController::class, 'adminDownload'])->middleware('signed')->name('admin.mission-assets.download');
        });
    });
});
