<?php

use App\Http\Controllers\Participant\InformationController;
use App\Http\Controllers\Participant\LegalAcceptanceController;
use App\Http\Controllers\Participant\RegistrationController;
use App\Http\Controllers\Participant\RegistrationDocumentController;
use App\Http\Controllers\Participant\RegistrationMemberController;
use App\Http\Controllers\Participant\RegistrationUploadSessionController;
use Illuminate\Support\Facades\Route;

Route::get('dashboard', fn () => redirect()->route('filament.participant.pages.participant-dashboard'))
    ->middleware(['auth', 'verified', 'role:participant', 'legal.current'])
    ->name('dashboard');

Route::middleware(['auth', 'verified', 'role:participant', 'legal.current'])
    ->prefix('participant')
    ->name('participant.')
    ->controller(InformationController::class)
    ->group(function (): void {
        Route::get('competitions', 'competitions')->name('competitions.index');
        Route::get('competitions/{slug}', 'competition')->name('competitions.show');
        Route::get('schedule', 'schedule')->name('schedule.index');
        Route::get('announcements', 'announcements')->name('announcements.index');
        Route::get('announcements/{slug}', 'announcement')->name('announcements.show');
        Route::get('profile', 'profile')->name('profile.show');
    });

Route::middleware(['auth', 'verified', 'role:participant'])->group(function (): void {
    Route::get('legal/acceptance', [LegalAcceptanceController::class, 'show'])->name('legal.acceptance.show');
    Route::post('legal/acceptance', [LegalAcceptanceController::class, 'store'])->middleware('throttle:6,1')->name('legal.acceptance.store');
});

Route::middleware(['auth', 'verified', 'role:participant', 'legal.current'])
    ->name('participant.registrations.')
    ->group(function (): void {
        Route::get('registrations', [RegistrationController::class, 'index'])->name('index');
        Route::get('competitions/{competition}/registration', [RegistrationController::class, 'start'])->name('start');
        Route::post('competitions/{competition}/registrations', [RegistrationController::class, 'store'])->middleware('throttle:10,1')->name('store');

        Route::scopeBindings()->group(function (): void {
            Route::get('registrations/{registration}', [RegistrationController::class, 'show'])->name('show');
            Route::get('registrations/{registration}/edit', [RegistrationController::class, 'edit'])->name('edit');
            Route::patch('registrations/{registration}', [RegistrationController::class, 'update'])->middleware('throttle:20,1')->name('update');
            Route::get('registrations/{registration}/review', [RegistrationController::class, 'review'])->name('review');
            Route::post('registrations/{registration}/submit', [RegistrationController::class, 'submit'])->middleware('throttle:registration-submit')->name('submit');

            Route::post('registrations/{registration}/members', [RegistrationMemberController::class, 'store'])->middleware('throttle:20,1')->name('members.store');
            Route::patch('registrations/{registration}/members/{member}', [RegistrationMemberController::class, 'update'])->middleware('throttle:20,1')->name('members.update');
            Route::delete('registrations/{registration}/members/{member}', [RegistrationMemberController::class, 'destroy'])->middleware('throttle:20,1')->name('members.destroy');

            Route::post('registrations/{registration}/documents', [RegistrationDocumentController::class, 'store'])->middleware('throttle:5,1')->name('documents.store');
            Route::post('registrations/{registration}/uploads', [RegistrationUploadSessionController::class, 'store'])->middleware('throttle:10,1,registration-uploads')->name('uploads.store');
            Route::get('registrations/{registration}/uploads', [RegistrationUploadSessionController::class, 'index'])->name('uploads.index');
            Route::get('registrations/{registration}/uploads/{uploadSession}', [RegistrationUploadSessionController::class, 'resume'])->name('uploads.show');
            Route::put('registrations/{registration}/uploads/{uploadSession}/chunks/{index}', [RegistrationUploadSessionController::class, 'chunk'])->whereNumber('index')->middleware('throttle:120,1,registration-upload-chunks')->name('uploads.chunks.store');
            Route::post('registrations/{registration}/uploads/{uploadSession}/finalize', [RegistrationUploadSessionController::class, 'finalize'])->middleware('throttle:10,1,registration-uploads')->name('uploads.finalize');
            Route::delete('registrations/{registration}/uploads/{uploadSession}', [RegistrationUploadSessionController::class, 'destroy'])->middleware('throttle:10,1,registration-uploads')->name('uploads.destroy');
        });
    });
