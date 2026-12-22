<?php

namespace Tests\Fixtures;

use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Tests\TestCase;

final class ApiLoggerFixture extends TestCase
{
    public function test_actual_success(): void
    {
        $this->getJson('/api/csrf-cookie?signature=SYNTHETIC_SECRET_LOGGER')->assertNoContent();
    }

    public function test_actual_status_failure(): void
    {
        $this->postJson('/api/login', ['password' => 'SYNTHETIC_SECRET_LOGGER', 'email' => 'SYNTHETIC_SECRET_LOGGER'])
            ->assertStatus(201);
    }

    public function test_actual_database_failure(): void
    {
        DB::statement('CREATE TABLE logger_fixture (email TEXT)');
        $this->assertDatabaseHas('logger_fixture', ['email' => 'SYNTHETIC_SECRET_LOGGER']);
    }

    public function test_actual_skip(): void
    {
        $this->markTestSkipped('SYNTHETIC_SECRET_LOGGER');
    }

    public function test_actual_business_effect(): void
    {
        DB::statement('CREATE TABLE logger_fixture (points_delta INTEGER)');
        DB::table('logger_fixture')->insert(['points_delta' => 7]);
        $this->assertBusinessEffect('logger_fixture', ['points_delta' => 7], ['points_delta' => DB::table('logger_fixture')->sum('points_delta')]);
    }

    public function test_no_status_expectation_is_invented(): void
    {
        $this->getJson('/api/csrf-cookie');
        $this->assertTrue(true);
    }

    public function test_unmatched_uri_is_redacted_and_not_covered(): void
    {
        $this->getJson('/api/member/programs/SYNTHETIC_SECRET_LOGGER/weights?token=SYNTHETIC_SECRET_LOGGER')->assertNotFound();
    }

    public function test_original_exception_is_preserved_and_redacted(): void
    {
        $this->withoutExceptionHandling();
        $this->expectException(NotFoundHttpException::class);
        $this->getJson('/api/SYNTHETIC_SECRET_LOGGER');
    }
}
