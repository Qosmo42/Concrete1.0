<?php

namespace App\Filament\Distributor\Resources\SalesRepResource\Pages;

use App\Filament\Distributor\Resources\SalesRepResource;
use App\Models\SalesRep;
use App\Models\User;
use Filament\Actions\DeleteAction;
use Filament\Resources\Pages\EditRecord;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class EditSalesRep extends EditRecord
{
    protected static string $resource = SalesRepResource::class;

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

        /** @var SalesRep $record */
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
        /** @var SalesRep $record */
        $record = $this->getRecord();
        $user = $record->user;

        if ($user) {
            $updates = [
                'name' => $record->name,
                'email' => $record->email,
                'phone' => $record->phone,
                'is_active' => $record->is_active,
            ];

            if (filled($this->newPassword)) {
                $updates['password'] = Hash::make($this->newPassword);
            }

            $user->update($updates);
        }
    }
}
