<?php

namespace App\Filament\Distributor\Resources\SalesRepResource\Pages;

use App\Filament\Distributor\Resources\SalesRepResource;
use App\Models\SalesRep;
use App\Models\User;
use Filament\Resources\Pages\CreateRecord;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class CreateSalesRep extends CreateRecord
{
    protected static string $resource = SalesRepResource::class;

    protected string $plainPassword = '';

    protected function mutateFormDataBeforeCreate(array $data): array
    {
        $this->plainPassword = (string) ($data['password'] ?? '');
        unset($data['password']);

        $email = strtolower(trim((string) $data['email']));
        $data['email'] = $email;

        if (User::where('email', $email)->exists()) {
            throw ValidationException::withMessages([
                'data.email' => 'This email address is already registered to another user.',
            ]);
        }

        return $data;
    }

    protected function handleRecordCreation(array $data): SalesRep
    {
        return DB::transaction(function () use ($data): SalesRep {
            $user = User::create([
                'name' => $data['name'],
                'email' => $data['email'],
                'password' => Hash::make($this->plainPassword),
                'role' => User::ROLE_SALES_REP,
                'phone' => $data['phone'] ?? null,
                'is_active' => (bool) ($data['is_active'] ?? true),
                'email_verified_at' => now(),
            ]);

            $data['user_id'] = $user->id;

            /** @var SalesRep $rep */
            $rep = static::getModel()::create($data);

            return $rep;
        });
    }

    protected function getRedirectUrl(): string
    {
        return $this->getResource()::getUrl('index');
    }
}
