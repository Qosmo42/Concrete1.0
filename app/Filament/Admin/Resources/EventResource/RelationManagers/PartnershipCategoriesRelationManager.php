<?php

namespace App\Filament\Admin\Resources\EventResource\RelationManagers;

use App\Actions\Partnerships\ManagePartnership;
use App\Models\Event;
use App\Models\PartnershipCategory;
use Filament\Actions\Action;
use Filament\Forms\Components\TextInput;
use Filament\Forms\Components\Toggle;
use Filament\Notifications\Notification;
use Filament\Resources\RelationManagers\RelationManager;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Model;

class PartnershipCategoriesRelationManager extends RelationManager
{
    protected static string $relationship = 'partnershipCategories';

    protected static ?string $title = 'Kategori partner';

    public static function canViewForRecord(Model $ownerRecord, string $pageClass): bool
    {
        return $ownerRecord instanceof Event && auth()->user()?->canAccessAdministration() === true;
    }

    public function table(Table $table): Table
    {
        return $table
            ->columns([
                TextColumn::make('name')->label('Kategori'),
                TextColumn::make('visual_priority')->label('Prioritas'),
                TextColumn::make('display_order')->label('Urutan'),
                TextColumn::make('is_active')->label('Aktif')->formatStateUsing(fn (bool $state): string => $state ? 'Ya' : 'Tidak'),
            ])
            ->headerActions([
                Action::make('createCategory')->label('Tambah kategori')
                    ->schema($this->fields())
                    ->authorize(fn (): bool => auth()->user()?->can('update', $this->event()) === true)
                    ->action(function (array $data): void {
                        app(ManagePartnership::class)->saveCategory(auth()->user(), $this->event(), null, $data);
                        Notification::make()->title('Kategori tersimpan')->success()->send();
                    }),
            ])
            ->recordActions([
                Action::make('editCategory')->label('Ubah')
                    ->schema($this->fields())
                    ->fillForm(fn (PartnershipCategory $record): array => $record->only(['name', 'visual_priority', 'display_order', 'is_active']))
                    ->authorize(fn (): bool => auth()->user()?->can('update', $this->event()) === true)
                    ->action(function (PartnershipCategory $record, array $data): void {
                        app(ManagePartnership::class)->saveCategory(auth()->user(), $this->event(), $record, $data);
                        Notification::make()->title('Kategori diperbarui')->success()->send();
                    }),
                Action::make('deleteCategory')->label('Hapus')
                    ->requiresConfirmation()
                    ->authorize(fn (): bool => auth()->user()?->can('update', $this->event()) === true)
                    ->action(function (PartnershipCategory $record): void {
                        app(ManagePartnership::class)->deleteCategory(auth()->user(), $this->event(), $record);
                        Notification::make()->title('Kategori dihapus')->success()->send();
                    }),
            ]);
    }

    /** @return array<int, mixed> */
    private function fields(): array
    {
        return [
            TextInput::make('name')->label('Nama kategori')->required()->maxLength(120),
            TextInput::make('visual_priority')->label('Prioritas visual')->numeric()->required()->default(1)->minValue(1)->maxValue(3),
            TextInput::make('display_order')->label('Urutan')->numeric()->required()->default(0)->minValue(0)->maxValue(9999),
            Toggle::make('is_active')->label('Aktif')->default(true),
        ];
    }

    private function event(): Event
    {
        abort_unless($this->ownerRecord instanceof Event, 404);

        return $this->ownerRecord;
    }
}
