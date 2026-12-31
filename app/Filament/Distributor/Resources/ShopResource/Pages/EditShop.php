<?php

namespace App\Filament\Distributor\Resources\ShopResource\Pages;

use App\Filament\Distributor\Resources\ShopResource;
use App\Models\Shop;
use App\Models\User;
use Filament\Actions\DeleteAction;
use Filament\Resources\Pages\EditRecord;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class EditShop extends EditRecord
{
    protected static string $resource = ShopResource::class;

    protected ?string $newPassword = null;

    protected function getHeaderActions(): array
    {
        return [
            DeleteAction::make(),
        ];
    }

    protected function mutateFormDataBeforeSave(array $data): array
    {
        $this->newPassword = filled($data['password'] ?? null) ? (string) $data['password'] : null;
        unset($data['password']);

        $email = strtolower(trim((string) $data['email']));
        $data['email'] = $email;

        /** @var Shop $record */
        $record = $this->getRecord();

        $conflict = User::where('email', $email)
            ->when($record->user_id, fn ($q) => $q->where('id', '!=', $record->user_id))
            ->exists();

        if ($conflict) {
            throw ValidationException::withMessages([
                'data.email' => 'This email address is already registered to another user.',
            ]);
        }

        return $data;
    }

    protected function afterSave(): void
    {
        /** @var Shop $record */
        $record = $this->getRecord();
        $user = $record->user;

        if ($user) {
            $updates = [
                'name' => $record->owner_name,
                'email' => $record->email,
                'phone' => $record->contact_no,
                'is_active' => $record->status === Shop::STATUS_APPROVED,
            ];

            if (filled($this->newPassword)) {
                $updates['password'] = Hash::make($this->newPassword);
            }

            $user->update($updates);
        }
    }
}
