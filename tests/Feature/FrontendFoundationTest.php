<?php

namespace Tests\Feature;

use Tests\TestCase;

class FrontendFoundationTest extends TestCase
{
    public function test_root_serves_the_frontend_host_and_local_font_assets(): void
    {
        $this->get('/')
            ->assertOk()
            ->assertSee('<html lang="id">', false)
            ->assertSee('id="app"', false)
            ->assertSee('class="skip-link"', false)
            ->assertSee('Plus Jakarta Sans', false)
            ->assertSee('font-display: swap', false)
            ->assertSee('/build/assets/app-', false)
            ->assertDontSee('Laravel has an incredibly rich ecosystem');
    }

    public function test_auth_shortcuts_and_phase_one_policy_pages_are_accessible(): void
    {
        // The SPA shell is served directly (History API routing), not redirected to a hash route.
        $this->get('/login')->assertOk()->assertSee('id="app"', false);
        $this->get('/register')->assertOk()->assertSee('id="app"', false);
        $this->postJson('/login')->assertMethodNotAllowed();
        $this->postJson('/register')->assertMethodNotAllowed();

        $titles = ['ketentuan-program' => 'Ketentuan Program', 'data-progres' => 'Pemrosesan Tracker Pribadi', 'leaderboard' => 'Ketentuan Leaderboard Program'];
        foreach ($titles as $slug => $title) {
            $this->get("/kebijakan/{$slug}")
                ->assertOk()
                ->assertSee('HAI+', false)
                ->assertSee($title, false);
        }

        $this->get('/kebijakan/tidak-ada')->assertNotFound();
    }
}
