<?php

namespace App\Filament\Resources\DistributorResource\Pages;

use App\Filament\Resources\DistributorResource;
use App\Models\Distributor;
use App\Models\User;
use Filament\Actions\DeleteAction;
use Filament\Actions\ViewAction;
use Filament\Resources\Pages\EditRecord;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class EditDistributor extends EditRecord
{
    protected static string $resource = DistributorResource::class;

    protected ?string $loginEmail = null;

    protected ?string $loginPassword = null;

    protected function getHeaderActions(): array
    {
        return [
            ViewAction::make(),
            DeleteAction::make(),
        ];
    }

    protected function mutateFormDataBeforeFill(array $data): array
    {
        /** @var Distributor $record */
        $record = $this->getRecord();
        $data['login_email'] = $record->user?->email ?? $record->business_email;

        return $data;
    }

    protected function mutateFormDataBeforeSave(array $data): array
    {
        $this->loginEmail = filled($data['login_email'] ?? null)
            ? strtolower(trim((string) $data['login_email']))
            : null;
        $this->loginPassword = filled($data['login_password'] ?? null)
            ? (string) $data['login_password']
            : null;

        unset($data['login_email'], $data['login_password']);

        /** @var Distributor $record */
        $record = $this->getRecord();

        if (filled($this->loginEmail)) {
            $conflict = User::where('email', $this->loginEmail)
                ->when($record->user_id, fn ($q) => $q->where('id', '!=', $record->user_id))
                ->exists();

            if ($conflict) {
                throw ValidationException::withMessages([
                    'data.login_email' => 'This login email is already in use by another account.',
                ]);
            }
        }

        return $data;
    }

    protected function afterSave(): void
    {
        /** @var Distributor $record */
        $record = $this->getRecord();
        $user = $record->user;

        if ($user) {
            $updates = [
                'name' => $record->owner_name,
                'phone' => $record->personal_contact,
                'is_active' => $record->status === Distributor::STATUS_ACTIVE,
            ];

            if (filled($this->loginEmail)) {
                $updates['email'] = $this->loginEmail;
            }

            if (filled($this->loginPassword)) {
                $updates['password'] = Hash::make($this->loginPassword);
            }

            $user->update($updates);
        } elseif (filled($this->loginEmail) && filled($this->loginPassword)) {
            $newUser = User::create([
                'name' => $record->owner_name,
                'email' => $this->loginEmail,
                'password' => Hash::make($this->loginPassword),
                'role' => User::ROLE_DISTRIBUTOR,
                'phone' => $record->personal_contact,
                'is_active' => $record->status === Distributor::STATUS_ACTIVE,
                'email_verified_at' => now(),
            ]);

            $record->update(['user_id' => $newUser->id]);
        }
    }
}
