<?php

namespace Tests\Support;

use PHPUnit\Event\Event;
use PHPUnit\Event\Test;
use PHPUnit\Event\TestRunner\ExecutionFinished;
use PHPUnit\Event\Tracer\Tracer;
use PHPUnit\Runner\Extension\Extension;
use PHPUnit\Runner\Extension\Facade;
use PHPUnit\Runner\Extension\ParameterCollection;
use PHPUnit\TextUI\Configuration\Configuration;

final class ApiTestExtension implements Extension, Tracer
{
    private ?string $current = null;

    private float $started = 0;

    private string $result = 'UNKNOWN';

    private ?string $reason = null;

    private string $kind = 'non_http';

    public function bootstrap(Configuration $configuration, Facade $facade, ParameterCollection $parameters): void
    {
        $facade->replaceOutput();
        ApiTestLog::begin();
        $facade->registerTracer($this);
    }

    public function trace(Event $event): void
    {
        if ($event instanceof ExecutionFinished) {
            $this->finish(0);
            ApiTestLog::summary();

            return;
        }
        if (! method_exists($event, 'test') || ! $event->test()->isTestMethod()) {
            return;
        }
        $test = $event->test();
        if ($event instanceof Test\PreparationStarted || $event instanceof Test\Skipped) {
            if ($this->current !== $test->id()) {
                $this->finish(0);
                $this->current = $test->id();
                $this->started = microtime(true);
                $this->result = 'UNKNOWN';
                $this->reason = null;
                $this->kind = str_contains($test->className(), '\\MySql\\') && str_contains($test->className(), 'ConcurrencyTest') ? 'service/concurrency' : 'non_http';
                ApiTestLog::start($test->className(), $test->methodName());
            }
        }
        if ($event instanceof Test\Passed && $this->result === 'UNKNOWN') {
            $this->result = 'PASS';
        } elseif ($event instanceof Test\Failed || $event instanceof Test\Errored || $event instanceof Test\PreparationFailed || $event instanceof Test\PreparationErrored) {
            $this->result = 'FAIL';
            $this->reason = class_basename($event).' (details redacted); inspect failing assertions in test source';
        } elseif ($event instanceof Test\Skipped) {
            $this->result = 'SKIP';
            $this->reason = 'PHPUnit skip: free-text reason redacted for secrets/PII';
        } elseif ($event instanceof Test\MarkedIncomplete) {
            $this->result = 'INCOMPLETE';
            $this->reason = 'PHPUnit incomplete: free-text reason redacted';
        } elseif ($event instanceof Test\ConsideredRisky) {
            $this->result = 'FAIL';
            $this->reason = 'PHPUnit risky test: details redacted';
        }
        if ($event instanceof Test\Finished) {
            $this->finish($event->numberOfAssertionsPerformed());
        }
    }

    private function finish(int $assertions): void
    {
        if ($this->current === null) {
            return;
        }
        ApiTestLog::finish($this->result, $assertions, (microtime(true) - $this->started) * 1000, $this->reason, $this->kind);
        $this->current = null;
    }
}
