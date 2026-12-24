<?php

namespace App\Filament\Admin\Resources\RegistrationResource\RelationManagers;

use App\Actions\Registrations\ReviewDocument;
use App\Models\Registration;
use App\Models\RegistrationDocument;
use Filament\Actions\Action;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\Textarea;
use Filament\Notifications\Notification;
use Filament\Resources\RelationManagers\RelationManager;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Model;

class DocumentsRelationManager extends RelationManager
{
    protected static string $relationship = 'documents';

    protected static ?string $title = 'Verifikasi dokumen';

    public static function canViewForRecord(Model $ownerRecord, string $pageClass): bool
    {
        return $ownerRecord instanceof Registration
            && auth()->user()?->canAccessAdministration() === true
            && auth()->user()->can('view', $ownerRecord);
    }

    public function table(Table $table): Table
    {
        return $table
            ->columns([
                TextColumn::make('requirement.name')->label('Persyaratan'),
                TextColumn::make('member.full_name')->label('Pemilik')->placeholder('Tim'),
                TextColumn::make('original_filename')->label('Berkas'),
                TextColumn::make('security_status')->label('Keamanan')->badge(),
                TextColumn::make('review_status')->label('Peninjauan')->badge(),
                TextColumn::make('reviewed_at')->label('Ditinjau')->dateTime('d M Y H:i', 'Asia/Jakarta'),
            ])
            ->recordActions([
                Action::make('preview')
                    ->label('Pratinjau privat')
                    ->url(fn (RegistrationDocument $record): string => route('admin.registrations.documents.preview', [$this->registration(), $record]))
                    ->openUrlInNewTab()
                    ->authorize(fn (RegistrationDocument $record): bool => $this->canReview($record))
                    ->visible(fn (RegistrationDocument $record): bool => $record->security_status === 'clean' && $record->upload_status === 'uploaded'),
                Action::make('download')
                    ->label('Unduh privat')
                    ->url(fn (RegistrationDocument $record): string => route('admin.registrations.documents.download', [$this->registration(), $record]))
                    ->authorize(fn (RegistrationDocument $record): bool => $this->canReview($record))
                    ->visible(fn (RegistrationDocument $record): bool => $record->security_status === 'clean' && $record->upload_status === 'uploaded'),
                Action::make('review')
                    ->label('Tinjau')
                    ->schema([
                        Select::make('status')->label('Keputusan')->options(['accepted' => 'Terima', 'rejected' => 'Tolak'])->required(),
                        Textarea::make('notes')->label('Catatan')->maxLength(2000),
                    ])
                    ->authorize(fn (RegistrationDocument $record): bool => $this->canReview($record))
                    ->visible(fn (RegistrationDocument $record): bool => $record->security_status === 'clean' && $record->upload_status === 'uploaded')
                    ->action(function (RegistrationDocument $record, array $data): void {
                        app(ReviewDocument::class)->execute(auth()->user(), $this->registration(), $record, $data['status'], $data['notes'] ?? null);
                        Notification::make()->title('Tinjauan dokumen tersimpan')->success()->send();
                    }),
            ]);
    }

    private function registration(): Registration
    {
        abort_unless($this->ownerRecord instanceof Registration, 404);

        return $this->ownerRecord;
    }

    private function canReview(RegistrationDocument $document): bool
    {
        return $document->registration_id === $this->registration()->id
            && auth()->user()?->canAccessAdministration() === true
            && auth()->user()->can('view', $this->registration());
    }
}
