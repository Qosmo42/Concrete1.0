<?php

namespace Tests\Feature\Console;

use App\Enums\UserRole;
use App\Models\User;
use Illuminate\Auth\Notifications\VerifyEmail;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class CreateAdminCommandTest extends TestCase
{
    use RefreshDatabase;

    public function test_command_creates_unverified_admin_with_hashed_password_and_sends_verification(): void
    {
        Notification::fake();

        $this->artisan('app:create-admin')
            ->expectsQuestion('Administrator name', 'PLAI Admin')
            ->expectsQuestion('Administrator email', 'ADMIN@EXAMPLE.COM')
            ->expectsQuestion('Password', 'StrongAdmin#2026')
            ->expectsQuestion('Confirm password', 'StrongAdmin#2026')
            ->expectsOutputToContain('Administrator account created.')
            ->doesntExpectOutputToContain('StrongAdmin#2026')
            ->assertExitCode(0);

        $admin = User::query()->where('email', 'admin@example.com')->sole();

        $this->assertSame(UserRole::Admin, $admin->role);
        $this->assertNull($admin->email_verified_at);
        $this->assertNotSame('StrongAdmin#2026', $admin->password);
        $this->assertTrue(password_verify('StrongAdmin#2026', $admin->password));
        Notification::assertSentTo($admin, VerifyEmail::class);
    }

    public function test_command_rejects_duplicate_email_without_promoting_existing_participant(): void
    {
        $participant = User::factory()->create(['email' => 'existing@example.com']);

        $this->artisan('app:create-admin')
            ->expectsQuestion('Administrator name', 'Attempted Admin')
            ->expectsQuestion('Administrator email', 'EXISTING@example.com')
            ->expectsQuestion('Password', 'StrongAdmin#2026')
            ->expectsQuestion('Confirm password', 'StrongAdmin#2026')
            ->expectsOutputToContain('alamat email sudah digunakan')
            ->assertExitCode(1);

        $this->assertSame(UserRole::Participant, $participant->fresh()->role);
        $this->assertSame(1, User::query()->count());
    }

    public function test_command_rejects_weak_password(): void
    {
        $this->artisan('app:create-admin')
            ->expectsQuestion('Administrator name', 'PLAI Admin')
            ->expectsQuestion('Administrator email', 'admin@example.com')
            ->expectsQuestion('Password', 'weakpassword')
            ->expectsQuestion('Confirm password', 'weakpassword')
            ->expectsOutputToContain('kata sandi')
            ->assertExitCode(1);

        $this->assertDatabaseMissing('users', ['email' => 'admin@example.com']);
    }
}
