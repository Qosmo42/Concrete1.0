<?php

namespace Tests\MySql;

use Illuminate\Foundation\Testing\TestCase;
use Tests\Support\LogsApiTests;

abstract class MySqlTestCase extends TestCase
{
    use LogsApiTests;

    public function createApplication()
    {
        $this->traitsUsedByTest = class_uses_recursive(static::class);

        return Application::boot();
    }
}
