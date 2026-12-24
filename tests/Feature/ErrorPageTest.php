<?php

use Illuminate\Support\Facades\Route;

it('renders a branded public error without exposing the exception', function (int $status) {
    config(['app.debug' => false]);

    Route::get('/_test/error-page', fn () => abort($status, 'Internal diagnostic marker'));

    $this->get('/_test/error-page')
        ->assertStatus($status)
        ->assertSee('lang="id"', false)
        ->assertSeeText('COLLECTIVA')
        ->assertSeeText((string) $status)
        ->assertSeeText('beranda')
        ->assertDontSee('Internal diagnostic marker')
        ->assertDontSee(base_path());
})->with([403, 404, 419, 429, 500]);
