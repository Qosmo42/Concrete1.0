<?php

namespace App\Filament\Resources\DistributorResource\Pages;

use App\Filament\Resources\DistributorResource;
use App\Models\Distributor;
use App\Models\User;
use Filament\Resources\Pages\CreateRecord;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class CreateDistributor extends CreateRecord
{
    protected static string $resource = DistributorResource::class;

    protected ?string $loginEmail = null;

    protected ?string $loginPassword = null;

    protected function mutateFormDataBeforeCreate(array $data): array
    {
        $this->loginEmail = strtolower(trim((string) ($data['login_email'] ?? $data['business_email'] ?? '')));
        $this->loginPassword = (string) ($data['login_password'] ?? '');

        unset($data['login_email'], $data['login_password']);

        if (filled($this->loginEmail)) {
            $existingUser = User::where('email', $this->loginEmail)->first();
            if ($existingUser && $existingUser->role !== User::ROLE_DISTRIBUTOR) {
                throw ValidationException::withMessages([
                    'data.login_email' => 'This email already belongs to a non-distributor user account.',
                ]);
            }
        }

        $data['approved_by'] = auth()->id();
        $data['approved_at'] = now();

        return $data;
    }

    protected function handleRecordCreation(array $data): Distributor
    {
        return DB::transaction(function () use ($data): Distributor {
            if (filled($this->loginEmail)) {
                $user = User::where('email', $this->loginEmail)->first();

                if (! $user) {
                    $user = User::create([
                        'name' => $data['owner_name'],
                        'email' => $this->loginEmail,
                        'password' => Hash::make($this->loginPassword),
                        'role' => User::ROLE_DISTRIBUTOR,
                        'phone' => $data['personal_contact'] ?? null,
                        'is_active' => ($data['status'] ?? Distributor::STATUS_ACTIVE) === Distributor::STATUS_ACTIVE,
                        'email_verified_at' => now(),
                    ]);
                }

                $data['user_id'] = $user->id;
            }

            /** @var Distributor $record */
            $record = static::getModel()::create($data);

            return $record;
        });
    }

    protected function getRedirectUrl(): string
    {
        return $this->getResource()::getUrl('index');
    }
}
