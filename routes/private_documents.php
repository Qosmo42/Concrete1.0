<?php

use App\Http\Controllers\Shared\PrivateRegistrationDocumentController;
use Illuminate\Support\Facades\Route;

Route::prefix('admin')->name('admin.')->middleware(['auth', 'verified', 'role:admin', 'admin.2fa'])->group(function (): void {
    Route::get('/registrations/{registration}/documents/{document}', [PrivateRegistrationDocumentController::class, 'adminDownload'])
        ->name('registrations.documents.download')->middleware('throttle:20,1');
    Route::get('/registrations/{registration}/documents/{document}/preview', [PrivateRegistrationDocumentController::class, 'adminPreview'])
        ->name('registrations.documents.preview')->middleware('throttle:60,1');
});

Route::middleware(['auth', 'verified', 'role:participant', 'legal.current'])->scopeBindings()->group(function (): void {
    Route::get('/registrations/{registration}/documents/{document}', [PrivateRegistrationDocumentController::class, 'participantDownload'])
        ->name('participant.registrations.documents.download')->middleware('throttle:30,1');
    Route::get('/registrations/{registration}/documents/{document}/preview', [PrivateRegistrationDocumentController::class, 'participantPreview'])
        ->name('participant.registrations.documents.preview')->middleware('throttle:60,1');
    Route::delete('/registrations/{registration}/documents/{document}', [PrivateRegistrationDocumentController::class, 'participantDestroy'])
        ->name('participant.registrations.documents.destroy')->middleware('throttle:10,1');
});
