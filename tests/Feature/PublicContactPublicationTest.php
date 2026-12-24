<?php

namespace Tests\Feature;

use App\Models\AccountRegistrationSetting;
use App\Models\Event;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class PublicContactPublicationTest extends TestCase
{
    use DatabaseTransactions;

    public function test_configured_contact_persons_stay_unpublished_until_operator_approval(): void
    {
        Event::factory()->published()->create(['year' => 2027]);
        config(['collectiva.contact_persons' => [['name' => 'Unapproved']]]);
        $approved = config('collectiva.public_admin_contacts');

        $this->get(route('contact'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('public/Contact')
                ->where('contactPersons', $approved),
            );

        $this->get(route('home'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where('contactPersons', $approved));
    }

    public function test_publication_requires_admin_and_can_be_reversed(): void
    {
        Event::factory()->published()->create(['year' => 2027]);
        $contact = ['name' => 'Contact'];
        config(['collectiva.contact_persons' => [$contact]]);
        $admin = User::factory()->admin()->withTwoFactor()->create();
        AccountRegistrationSetting::setContactsPublished($admin, true);
        $this->get(route('contact'))->assertInertia(fn (Assert $page) => $page
            ->where('contactPersons', [...config('collectiva.public_admin_contacts'), $contact]));
        AccountRegistrationSetting::setContactsPublished($admin, false);
        $this->get(route('contact'))->assertInertia(fn (Assert $page) => $page
            ->where('contactPersons', config('collectiva.public_admin_contacts')));
    }
}
