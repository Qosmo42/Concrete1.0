<?php

namespace App\Filament\Distributor\Resources\ShopResource\Pages;

use App\Filament\Distributor\Resources\ShopResource;
use App\Models\Shop;
use App\Models\User;
use Filament\Resources\Pages\CreateRecord;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class CreateShop extends CreateRecord
{
    protected static string $resource = ShopResource::class;

    protected string $plainPassword = '';

    protected function mutateFormDataBeforeCreate(array $data): array
    {
        $this->plainPassword = trim((string) ($data['password'] ?? ''));
        unset($data['password']);

        $email = strtolower(trim((string) $data['email']));
        $data['email'] = $email;

        $existingUser = User::where('email', $email)->first();

        if ($existingUser && $existingUser->role !== User::ROLE_SHOP_OWNER) {
            throw ValidationException::withMessages([
                'data.email' => 'This email address is already registered to a non-shop user account.',
            ]);
        }

        if (! $existingUser && $this->plainPassword === '') {
            throw ValidationException::withMessages([
                'data.password' => 'A password is required when creating a new shop owner account.',
            ]);
        }

        return $data;
    }

    protected function handleRecordCreation(array $data): Shop
    {
        return DB::transaction(function () use ($data): Shop {
            $user = User::where('email', $data['email'])->first();

            if (! $user) {
                $user = User::create([
                    'name' => $data['owner_name'],
                    'email' => $data['email'],
                    'password' => Hash::make($this->plainPassword),
                    'role' => User::ROLE_SHOP_OWNER,
                    'phone' => $data['contact_no'] ?? null,
                    'is_active' => ($data['status'] ?? Shop::STATUS_APPROVED) === Shop::STATUS_APPROVED,
                    'email_verified_at' => now(),
                ]);
            } elseif (($data['status'] ?? Shop::STATUS_APPROVED) === Shop::STATUS_APPROVED && ! $user->is_active) {
                $user->update(['is_active' => true]);
            }

            $data['user_id'] = $user->id;

            /** @var Shop $shop */
            $shop = static::getModel()::create($data);

            return $shop;
        });
    }

    protected function getRedirectUrl(): string
    {
        return $this->getResource()::getUrl('index');
    }
}
