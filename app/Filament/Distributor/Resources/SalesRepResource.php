<?php

namespace App\Filament\Distributor\Resources;

use App\Filament\Distributor\Resources\SalesRepResource\Pages;
use App\Models\SalesRep;
use App\Support\DistributorContext;
use BackedEnum;
use Filament\Actions\BulkActionGroup;
use Filament\Actions\DeleteAction;
use Filament\Actions\DeleteBulkAction;
use Filament\Actions\EditAction;
use Filament\Forms\Components\TextInput;
use Filament\Forms\Components\Toggle;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Schema;
use Filament\Tables;
use Filament\Tables\Table;
use Illuminate\Validation\Rules\Unique;
use UnitEnum;

class SalesRepResource extends DistributorResourceBase
{
    protected static ?string $model = SalesRep::class;

    protected static string | BackedEnum | null $navigationIcon = 'heroicon-o-identification';

    protected static string | UnitEnum | null $navigationGroup = 'Users';

    protected static ?string $navigationLabel = 'Sales Reps';

    protected static ?int $navigationSort = 1;

    public static function form(Schema $schema): Schema
    {
        return $schema
            ->components([
                Section::make('Sales Representative Details')
                    ->columns(2)
                    ->schema([
                        TextInput::make('name')
                            ->label('Name')
                            ->required()
                            ->maxLength(100)
                            ->placeholder('e.g., Nuwan Bandara'),

                        TextInput::make('id_no')
                            ->label('ID No (NIC / Staff ID)')
                            ->required()
                            ->maxLength(40)
                            ->placeholder('e.g., 199512345678 / SR-01')
                            ->unique(
                                table: SalesRep::class,
                                column: 'id_no',
                                ignoreRecord: true,
                                modifyRuleUsing: fn (Unique $rule) => $rule->where('distributor_id', DistributorContext::id()),
                            ),

                        TextInput::make('email')
                            ->label('Email')
                            ->email()
                            ->required()
                            ->maxLength(120)
                            ->placeholder('rep@distributor.lk')
                            ->unique(
                                table: SalesRep::class,
                                column: 'email',
                                ignoreRecord: true,
                                modifyRuleUsing: fn (Unique $rule) => $rule->where('distributor_id', DistributorContext::id()),
                            ),

                        TextInput::make('password')
                            ->label(fn (string $operation): string => $operation === 'create' ? 'Password' : 'Reset Password (Optional)')
                            ->password()
                            ->revealable()
                            ->autocomplete('new-password')
                            ->required(fn (string $operation): bool => $operation === 'create')
                            ->minLength(8)
                            ->placeholder(fn (string $operation): string => $operation === 'create' ? 'Enter password (min. 8 chars)' : 'Leave blank to keep current password'),

                        TextInput::make('phone')
                            ->label('Contact No (Optional)')
                            ->tel()
                            ->maxLength(30)
                            ->placeholder('+94 77 123 4567'),

                        Toggle::make('is_active')
                            ->label('Active Account')
                            ->default(true),
                    ]),
            ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('name')
            ->columns([
                Tables\Columns\TextColumn::make('name')
                    ->label('Name')
                    ->searchable()
                    ->sortable()
                    ->weight('bold'),

                Tables\Columns\TextColumn::make('id_no')
                    ->label('ID No')
                    ->badge()
                    ->color('primary')
                    ->searchable()
                    ->sortable(),

                Tables\Columns\TextColumn::make('email')
                    ->label('Email')
                    ->description(fn (SalesRep $record): ?string => $record->phone)
                    ->searchable(['email', 'phone'])
                    ->copyable(),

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
            ->emptyStateHeading('No sales reps added yet')
            ->emptyStateDescription('Add sales representatives to assign deliveries and field orders.');
    }

    public static function getPages(): array
    {
        return [
            'index' => Pages\ListSalesReps::route('/'),
            'create' => Pages\CreateSalesRep::route('/create'),
            'edit' => Pages\EditSalesRep::route('/{record}/edit'),
        ];
    }
}
