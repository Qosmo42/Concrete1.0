<?php

namespace App\Filament\Admin\Resources;

use App\Filament\Admin\Resources\LegalDocumentVersionResource\Pages\ListLegalDocumentVersions;
use App\Models\LegalDocumentVersion;
use Filament\Actions\Action;
use Filament\Forms\Components\DatePicker;
use Filament\Forms\Components\Field;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Table;
use UnitEnum;

class LegalDocumentVersionResource extends AdminReadOnlyResource
{
    protected static ?string $model = LegalDocumentVersion::class;

    protected static ?string $navigationLabel = 'Dokumen Legal';

    protected static string|UnitEnum|null $navigationGroup = 'SISTEM';

    protected static string|\BackedEnum|null $navigationIcon = Heroicon::OutlinedDocumentText;

    /** @return array<int, Field> */
    public static function fields(): array
    {
        return [
            Select::make('type')->label('Jenis')->options(['privacy' => 'Privasi', 'terms' => 'Ketentuan', 'school_consent' => 'SOP persetujuan sekolah'])->required(),
            TextInput::make('title')->label('Judul')->required()->maxLength(255),
            TextInput::make('version')->label('Versi')->required()->maxLength(80),
            DatePicker::make('effective_date')->label('Tanggal berlaku')->required(),
            Textarea::make('content')->label('Isi dokumen')->required()->rows(20),
        ];
    }

    public static function table(Table $table): Table
    {
        return $table->columns([
            TextColumn::make('type')->label('Jenis'),
            TextColumn::make('title')->label('Judul'),
            TextColumn::make('version')->label('Versi'),
            TextColumn::make('effective_date')->label('Berlaku')->date(),
            TextColumn::make('published_at')->label('Diterbitkan')->dateTime('d M Y H:i', 'Asia/Jakarta')->placeholder('Draf'),
            TextColumn::make('approved_by')->label('ID penyetuju'),
        ])->recordActions([
            Action::make('viewDocument')->label('Lihat')->schema(array_map(fn ($field) => $field->disabled(), self::fields()))
                ->fillForm(fn (LegalDocumentVersion $record): array => $record->only(['type', 'title', 'version', 'content', 'effective_date']))
                ->modalSubmitAction(false)->modalCancelActionLabel('Tutup')
                ->authorize(fn (): bool => self::canViewAny()),
            Action::make('editDraft')->label('Ubah draf')->schema(self::fields())
                ->visible(fn (LegalDocumentVersion $record): bool => $record->published_at === null)
                ->authorize(fn (): bool => self::canViewAny())
                ->fillForm(fn (LegalDocumentVersion $record): array => $record->only(['type', 'title', 'version', 'content', 'effective_date']))
                ->action(fn (LegalDocumentVersion $record, array $data) => LegalDocumentVersion::saveDraft(auth()->user(), $data, $record)),
            Action::make('publish')->label('Terbitkan')->requiresConfirmation()
                ->modalDescription('Pastikan isi, versi, tanggal berlaku, dan persetujuan resmi benar. Dokumen yang diterbitkan tidak dapat diubah.')
                ->visible(fn (LegalDocumentVersion $record): bool => $record->published_at === null && $record->effective_date !== null)
                ->authorize(fn (): bool => self::canViewAny())
                ->action(fn (LegalDocumentVersion $record) => $record->publish(auth()->user())),
        ]);
    }

    public static function getPages(): array
    {
        return ['index' => ListLegalDocumentVersions::route('/')];
    }
}
