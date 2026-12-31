<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class UserSeeder extends Seeder
{
    public function run(): void
    {
        User::firstOrCreate(
            ['email' => 'bee2bix2027@gmail.com'],
            [
                'name' => 'Bee2Bix Super Admin',
                'password' => Hash::make('Bee2bix@#2027'),
                'role' => User::ROLE_SUPER_ADMIN,
                'phone' => '+94 77 000 2027',
                'is_active' => true,
                'email_verified_at' => now(),
            ]
        );
    }
}
