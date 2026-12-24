<?php

use App\Http\Controllers\Admin\CompetitionController;
use App\Http\Controllers\Admin\ContentController;
use App\Http\Controllers\Admin\EventController;
use App\Http\Controllers\Admin\PartnershipController;
use App\Http\Controllers\Admin\RegistrationController;
use Illuminate\Support\Facades\Route;

Route::prefix('admin')->name('admin.')->middleware(['auth', 'verified', 'role:admin', 'admin.2fa'])->group(function (): void {
    Route::get('/', fn () => redirect()->route('filament.admin.pages.admin-dashboard'))->name('dashboard');

    Route::controller(PartnershipController::class)->name('partners.')->group(function (): void {
        Route::get('/partners', 'index')->name('index');
        Route::prefix('/events/{event}/partnerships')->group(function (): void {
            Route::post('/categories/{category?}', 'category')->whereNumber('category')->name('category');
            Route::delete('/categories/{category}', 'deleteCategory')->whereNumber('category')->name('category.delete');
            Route::post('/partners/{partner?}', 'save')->whereNumber('partner')->middleware('throttle:30,1')->name('save');
            Route::delete('/partners/{partner}', 'destroy')->whereNumber('partner')->name('destroy');
            Route::get('/partners/{partner}/logo', 'logo')->whereNumber('partner')->name('logo');
        });
    });

    Route::get('/events', [EventController::class, 'index'])->name('events.index');
    Route::post('/events', [EventController::class, 'store'])->name('events.store');
    Route::patch('/events/{event}', [EventController::class, 'update'])->name('events.update');
    Route::post('/events/{event}/publish', [EventController::class, 'publish'])->name('events.publish');
    Route::post('/events/{event}/unpublish', [EventController::class, 'unpublish'])->name('events.unpublish');

    Route::get('/competitions', [CompetitionController::class, 'index'])->name('competitions.index');
    Route::post('/competitions', [CompetitionController::class, 'store'])->name('competitions.store');
    Route::patch('/competitions/{competition}', [CompetitionController::class, 'update'])->name('competitions.update');
    Route::post('/competitions/{competition}/publish', [CompetitionController::class, 'publish'])->name('competitions.publish');
    Route::post('/competitions/{competition}/unpublish', [CompetitionController::class, 'unpublish'])->name('competitions.unpublish');
    Route::post('/competitions/{competition}/activate-registration', [CompetitionController::class, 'activateRegistration'])->name('competitions.activate-registration');
    Route::post('/competitions/{competition}/deactivate-registration', [CompetitionController::class, 'deactivateRegistration'])->name('competitions.deactivate-registration');

    Route::get('/registrations', [RegistrationController::class, 'index'])->name('registrations.index');
    Route::get('/registrations/{registration}', [RegistrationController::class, 'show'])->name('registrations.show');
    Route::post('/registrations/{registration}/approve', [RegistrationController::class, 'approve'])->name('registrations.approve');
    Route::post('/registrations/{registration}/revision', [RegistrationController::class, 'requestRevision'])->name('registrations.revision');
    Route::post('/registrations/{registration}/reject', [RegistrationController::class, 'reject'])->name('registrations.reject');
    Route::patch('/registrations/{registration}/documents/{document}/review', [RegistrationController::class, 'reviewDocument'])->name('registrations.documents.review')->middleware('throttle:20,1');

    Route::get('/activity', [RegistrationController::class, 'activity'])->name('activity.index');

    Route::get('/requirements', [ContentController::class, 'requirements'])->name('requirements.index');
    Route::post('/requirements', [ContentController::class, 'storeRequirement'])->name('requirements.store');
    Route::patch('/competitions/{competition}/requirements/{requirement}', [ContentController::class, 'updateRequirement'])->name('requirements.update');

    Route::get('/timelines', [ContentController::class, 'timelines'])->name('timelines.index');
    Route::post('/timelines', [ContentController::class, 'storeTimeline'])->name('timelines.store');
    Route::patch('/timelines/{timeline}', [ContentController::class, 'updateTimeline'])->name('timelines.update');

    Route::get('/announcements', [ContentController::class, 'announcements'])->name('announcements.index');
    Route::post('/announcements', [ContentController::class, 'storeAnnouncement'])->name('announcements.store');
    Route::patch('/announcements/{announcement}', [ContentController::class, 'updateAnnouncement'])->name('announcements.update');
});
