<?php

namespace App\Filament\Admin\Resources;

use App\Filament\Admin\Resources\AdminAuditResource\Pages\ListAdminAudits;
use App\Filament\Admin\Resources\AdminAuditResource\Pages\ViewAdminAudit;
use App\Models\AdminAudit;
use Filament\Infolists\Components\TextEntry;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Schema;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Table;
use UnitEnum;

class AdminAuditResource extends AdminReadOnlyResource
{
    protected static ?string $model = AdminAudit::class;

    protected static ?string $navigationLabel = 'Aktivitas';

    protected static string|UnitEnum|null $navigationGroup = 'SISTEM';

    protected static ?int $navigationSort = 2;

    protected static string|\BackedEnum|null $navigationIcon = Heroicon::OutlinedClipboardDocumentCheck;

    public static function infolist(Schema $schema): Schema
    {
        return $schema->components([
            Section::make('Detail')->schema([
                TextEntry::make('action')->label('Aksi'),
                TextEntry::make('user.name')->label('Admin'),
                TextEntry::make('subject_type')->label('Jenis subjek'),
                TextEntry::make('subject_id')->label('ID subjek'),
                TextEntry::make('created_at')->label('Waktu')->dateTime('d M Y H:i', 'Asia/Jakarta'),
            ])->columns(2),
        ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->columns([
                TextColumn::make('action')->label('Aksi')->searchable(),
                TextColumn::make('user.name')->label('Admin'),
                TextColumn::make('subject_type')->label('Subjek'),
                TextColumn::make('created_at')->label('Waktu')->dateTime('d M Y H:i', 'Asia/Jakarta'),
            ])
            ->recordUrl(fn (AdminAudit $record): string => static::getUrl('view', ['record' => $record]));
    }

    public static function getPages(): array
    {
        return [
            'index' => ListAdminAudits::route('/'),
            'view' => ViewAdminAudit::route('/{record}'),
        ];
    }
}
