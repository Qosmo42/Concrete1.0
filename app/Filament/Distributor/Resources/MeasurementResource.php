<?php

namespace App\Filament\Distributor\Resources;

use App\Filament\Distributor\Resources\MeasurementResource\Pages;
use App\Models\Measurement;
use App\Support\DistributorContext;
use BackedEnum;
use Filament\Actions\BulkActionGroup;
use Filament\Actions\DeleteAction;
use Filament\Actions\DeleteBulkAction;
use Filament\Actions\EditAction;
use Filament\Forms\Components\TextInput;
use Filament\Forms\Components\Toggle;
use Filament\Schemas\Components\Grid;
use Filament\Schemas\Schema;
use Filament\Tables;
use Filament\Tables\Table;
use Illuminate\Validation\Rules\Unique;
use UnitEnum;

class MeasurementResource extends DistributorResourceBase
{
    protected static ?string $model = Measurement::class;

    protected static string | BackedEnum | null $navigationIcon = 'heroicon-o-scale';

    protected static string | UnitEnum | null $navigationGroup = 'Product Management';

    protected static ?string $navigationLabel = 'Measurements';

    protected static ?int $navigationSort = 2;

    public static function form(Schema $schema): Schema
    {
        return $schema
            ->components([
                Grid::make(2)->schema([
                    TextInput::make('name')
                        ->label('Unit Name')
                        ->required()
                        ->maxLength(60)
                        ->placeholder('e.g., Kilogram, Litre, Box, Bottle'),

                    TextInput::make('symbol')
                        ->label('Dimension / Symbol')
                        ->required()
                        ->maxLength(20)
                        ->placeholder('e.g., kg, l, ml, g, tin, bottle, card, box, m, cm')
                        ->unique(
                            table: Measurement::class,
                            column: 'symbol',
                            ignoreRecord: true,
                            modifyRuleUsing: fn (Unique $rule) => $rule->where('distributor_id', DistributorContext::id()),
                        ),

                    Toggle::make('is_active')
                        ->label('Active')
                        ->default(true),
                ]),
            ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('symbol')
            ->columns([
                Tables\Columns\TextColumn::make('symbol')
                    ->label('Dimension')
                    ->badge()
                    ->color('primary')
                    ->searchable()
                    ->sortable(),

                Tables\Columns\TextColumn::make('name')
                    ->label('Unit Name')
                    ->searchable()
                    ->sortable()
                    ->weight('bold'),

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
            ->emptyStateHeading('No measurement units yet')
            ->emptyStateDescription('Add units like l, ml, g, kg, tin, bottle, card, box, m, cm.');
    }

    public static function getPages(): array
    {
        return [
            'index' => Pages\ManageMeasurements::route('/'),
        ];
    }
}
