<?php

namespace Tests\Feature;

use Tests\TestCase;

class HaiFlagsCommandTest extends TestCase
{
    public function test_command_runs_and_warns_on_unused_env_vars(): void
    {
        putenv('HAI_SUBMISSION_SCREENSHOT_MAX_KB=1024');

        $this->artisan('hai:flags')
            ->assertExitCode(0)
            ->expectsOutputToContain('HAI_SUBMISSION_SCREENSHOT_MAX_KB: not read anywhere');

        putenv('HAI_SUBMISSION_SCREENSHOT_MAX_KB');
    }
}
