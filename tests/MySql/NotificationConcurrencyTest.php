<?php

namespace Tests\MySql;

use Illuminate\Support\Facades\DB;

final class NotificationConcurrencyTest extends PhaseTwoTestCase
{
    public function test_same_event_is_delivered_once_under_concurrent_service_calls(): void
    {
        $member = $this->member();
        $key = 'referral:'.$member->public_id.':approved';
        $payload = ['resource_id' => $member->public_id, 'status' => 'approved'];
        $job = ['operation' => 'notify', 'arguments' => [$member->id, 'referral_status', $key, $payload]];
        $results = $this->race([$job, $job], 'program_members', $member->id);

        $this->assertOutcomes($results, [200, 200]);
        $query = DB::table('notifications')->where('program_member_id', $member->id)->where('event_key', $key);
        $this->assertSame(1, $query->count());
        $record = $query->first();
        $this->assertSame('referral_status', $record->event_type);
        $this->assertSame('in_app', $record->channel);
        $this->assertSame('delivered', $record->status);
        $this->assertNotNull($record->sent_at);
        $this->assertNull($record->read_at);
        $actual = json_decode($record->payload_json, true, flags: JSON_THROW_ON_ERROR);
        ksort($actual);
        $this->assertSame($payload, $actual);
        $this->assertMatchesRegularExpression('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D', $record->public_id);
        $this->assertSame(100, $this->balance($member));
    }
}
