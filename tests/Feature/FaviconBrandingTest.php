<?php

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Support\LegalFixtures;

uses(RefreshDatabase::class);

it('uses the same relative favicon links on public, authentication and both authenticated panels', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $participant = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($participant);

    $responses = [
        $this->get('/'),
        $this->get('/login'),
        $this->actingAs($admin)->get('/admin-v2'),
        $this->actingAs($participant)->get('/participant-v2'),
    ];

    foreach ($responses as $response) {
        $response->assertOk()
            ->assertSee('href="/favicon.ico"', false)
            ->assertSee('href="/favicon-16x16.png"', false)
            ->assertSee('href="/favicon-32x32.png"', false)
            ->assertSee('href="/apple-touch-icon.png"', false)
            ->assertDontSee('favicon.svg', false);
    }
});
