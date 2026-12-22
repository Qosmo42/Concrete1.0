<?php

use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return view('welcome');
});

Route::view('/login', 'welcome')->name('login');
Route::view('/register', 'welcome');
Route::view('/activation', 'welcome');

Route::view('/member/{page}', 'welcome')->whereIn('page', [
    'home', 'tracker', 'missions', 'rewards', 'leaderboard', 'profile', 'notifications',
    'profile/edit', 'profile/social', 'profile/privacy', 'profile/data-rights',
]);
Route::view('/admin/{page}', 'welcome')->whereIn('page', [
    'dashboard', 'members', 'missions', 'submissions',
    'points', 'reports', 'profile',
]);

Route::get('/admin/participation', fn (\Illuminate\Http\Request $request) =>
    redirect('/admin/reports'.($request->getQueryString() ? '?'.$request->getQueryString() : '')));

Route::get('/kebijakan/{slug}', function (string $slug) {
    $policies = [
        'ketentuan-program' => config('consent_documents.program_terms'),
        'data-progres' => config('consent_documents.progress_data'),
        'leaderboard' => config('consent_documents.leaderboard'),
    ];

    abort_unless(isset($policies[$slug]), 404);

    return view('policies.show', ['policy' => $policies[$slug]]);
})->whereIn('slug', ['ketentuan-program', 'data-progres', 'leaderboard']);
