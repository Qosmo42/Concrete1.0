<?php

namespace App\Filament\Distributor\Resources;

use App\Filament\Distributor\Resources\SupplierResource\Pages;
use App\Models\Supplier;
use BackedEnum;
use Filament\Actions\BulkActionGroup;
use Filament\Actions\DeleteAction;
use Filament\Actions\DeleteBulkAction;
use Filament\Actions\EditAction;
use Filament\Forms\Components\FileUpload;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Forms\Components\Toggle;
use Filament\Schemas\Components\Grid;
use Filament\Schemas\Schema;
use Filament\Tables;
use Filament\Tables\Table;
use UnitEnum;

class SupplierResource extends DistributorResourceBase
{
    protected static ?string $model = Supplier::class;

    protected static string | BackedEnum | null $navigationIcon = 'heroicon-o-truck';

    protected static string | UnitEnum | null $navigationGroup = 'Product Management';

    protected static ?string $navigationLabel = 'Suppliers';

    protected static ?int $navigationSort = 1;

    public static function form(Schema $schema): Schema
    {
        return $schema
            ->components([
                Grid::make(2)->schema([
                    TextInput::make('name')
                        ->label('Supplier Name')
                        ->required()
                        ->maxLength(120)
                        ->placeholder('e.g., Unilever Sri Lanka Distributors'),

                    TextInput::make('contact_person')
                        ->label('Contact Person')
                        ->maxLength(100)
                        ->placeholder('e.g., Chamara Fernando'),

                    TextInput::make('phone')
                        ->label('Contact No')
                        ->tel()
                        ->required()
                        ->maxLength(30)
                        ->placeholder('+94 11 234 5678'),

                    TextInput::make('email')
                        ->label('Email Address')
                        ->email()
                        ->maxLength(120)
                        ->placeholder('supply@vendor.lk'),

                    FileUpload::make('logo')
                        ->label('Supplier Logo')
                        ->disk(\App\Support\MediaStorage::disk())
                        ->directory('supplier-logos')
                        ->image()
                        ->maxSize(1023)
                        ->acceptedFileTypes(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'])
                        ->helperText('Optional. PNG, JPG, WEBP, or SVG under 1 MB.')
                        ->columnSpanFull(),

                    Textarea::make('address')
                        ->label('Address')
                        ->rows(2)
                        ->maxLength(255)
                        ->columnSpanFull(),

                    Textarea::make('notes')
                        ->label('Notes')
                        ->rows(2)
                        ->columnSpanFull(),

                    Toggle::make('is_active')
                        ->label('Active Supplier')
                        ->default(true),
                ]),
            ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('name')
            ->columns([
                Tables\Columns\ViewColumn::make('name')
                    ->label('Supplier Name')
                    ->view('filament.distributor.tables.columns.supplier-identity')
                    ->searchable(['name', 'contact_person'])
                    ->sortable(),

                Tables\Columns\TextColumn::make('phone')
                    ->label('Contact')
                    ->description(fn (Supplier $record): ?string => $record->email)
                    ->searchable(['phone', 'email'])
                    ->copyable(),

                Tables\Columns\TextColumn::make('address')
                    ->label('Address')
                    ->limit(36)
                    ->placeholder('—'),

                Tables\Columns\IconColumn::make('is_active')
                    ->label('Active')
                    ->boolean()
                    ->sortable(),
            ])
            ->recordActions([
                EditAction::make(),
                DeleteAction::make(),
            ])
            ->toolbarActions([
                BulkActionGroup::make([
                    DeleteBulkAction::make(),
                ]),
            ])
            ->emptyStateHeading('No suppliers added yet')
            ->emptyStateDescription('Add your wholesale product suppliers to start creating Purchase Orders and GRNs.');
    }

    public static function getPages(): array
    {
        return [
            'index' => Pages\ManageSuppliers::route('/'),
        ];
    }
}
