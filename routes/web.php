<?php

use App\Http\Controllers\Auth\OauthController;
use App\Http\Controllers\Public\PublicWebsiteController;
use App\Models\LegalDocumentVersion;
use App\Support\LegalDocument;
use Illuminate\Support\Facades\Route;
use Inertia\Inertia;

require __DIR__.'/participant.php';
require __DIR__.'/admin.php';
require __DIR__.'/private_documents.php';

Route::get('/auth/{provider}/redirect', [OauthController::class, 'redirect'])->where('provider', 'google')->middleware('throttle:oauth')->name('oauth.redirect');
Route::get('/settings/oauth/{provider}/link', [OauthController::class, 'linkRedirect'])->where('provider', 'google')->middleware(['auth', 'verified', 'role:participant', 'legal.current', 'password.confirm', 'throttle:oauth'])->name('oauth.link');
Route::post('/auth/{provider}/register', [OauthController::class, 'registerRedirect'])->where('provider', 'google')->middleware('throttle:oauth')->name('oauth.register');
Route::get('/auth/{provider}/callback', [OauthController::class, 'callback'])->where('provider', 'google')->middleware('throttle:oauth')->name('oauth.callback');
Route::redirect('/privacy', '/privacy-policy');
Route::get('/privacy-policy', function (LegalDocument $presenter) {
    $document = LegalDocumentVersion::current('privacy');

    return Inertia::render('public/Privacy', ['document' => $presenter->present('privacy', $document?->content, $document?->version, $document?->effective_date?->toDateString(), $document !== null)]);
})->name('privacy');
Route::get('/terms-of-service', function (LegalDocument $presenter) {
    $document = LegalDocumentVersion::current('terms');

    return Inertia::render('public/Terms', ['document' => $presenter->present('terms', $document?->content, $document?->version, $document?->effective_date?->toDateString(), $document !== null)]);
})->name('terms');

Route::controller(PublicWebsiteController::class)->group(function () {
    Route::get('/', 'home')->name('home');
    Route::get('/partners/{partner}/logo', 'partnerLogo')->whereNumber('partner')->name('partners.logo');
    Route::get('/about', 'about')->name('about');
    Route::get('/faq', 'faq')->name('faq');
    Route::get('/contact', 'contact')->name('contact');
    Route::get('/competitions', 'competitions')->name('competitions.index');
    Route::get('/competitions/{slug}', 'competition')->name('competitions.show');
    Route::get('/timeline', 'timeline')->name('timeline.index');
    Route::get('/timeline/calendar.ics', 'calendar')->name('timeline.calendar');
    Route::get('/announcements', 'announcements')->name('announcements.index');
    Route::get('/announcements/{slug}', 'announcement')->name('announcements.show');
});

require __DIR__.'/settings.php';
