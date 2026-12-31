<?php

namespace App\Filament\Distributor\Resources;

use App\Filament\Distributor\Resources\BrandResource\Pages;
use App\Models\Brand;
use App\Support\DistributorContext;
use BackedEnum;
use Filament\Actions\BulkActionGroup;
use Filament\Actions\DeleteAction;
use Filament\Actions\DeleteBulkAction;
use Filament\Actions\EditAction;
use Filament\Forms\Components\FileUpload;
use Filament\Forms\Components\TextInput;
use Filament\Forms\Components\Toggle;
use Filament\Schemas\Schema;
use Filament\Tables;
use Filament\Tables\Table;
use Illuminate\Validation\Rules\Unique;
use UnitEnum;

class BrandResource extends DistributorResourceBase
{
    protected static ?string $model = Brand::class;

    protected static string | BackedEnum | null $navigationIcon = 'heroicon-o-tag';

    protected static string | UnitEnum | null $navigationGroup = 'Product Management';

    protected static ?string $navigationLabel = 'Brands';

    protected static ?int $navigationSort = 4;

    public static function form(Schema $schema): Schema
    {
        return $schema
            ->components([
                TextInput::make('name')
                    ->label('Brand Name')
                    ->required()
                    ->maxLength(120)
                    ->placeholder('e.g., Maliban, Anchor, Munchee, Highland')
                    ->unique(
                        table: Brand::class,
                        column: 'name',
                        ignoreRecord: true,
                        modifyRuleUsing: fn (Unique $rule) => $rule->where('distributor_id', DistributorContext::id()),
                    ),

                FileUpload::make('logo')
                    ->label('Brand Logo')
                    ->disk(\App\Support\MediaStorage::disk())
                    ->directory('brand-logos')
                    ->image()
                    ->maxSize(1023)
                    ->acceptedFileTypes(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'])
                    ->helperText('Optional. PNG, JPG, WEBP, or SVG under 1 MB.'),

                Toggle::make('is_active')
                    ->label('Active Brand')
                    ->default(true),
            ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('name')
            ->columns([
                Tables\Columns\ViewColumn::make('name')
                    ->label('Brand')
                    ->view('filament.distributor.tables.columns.brand-identity')
                    ->searchable()
                    ->sortable(),

                Tables\Columns\TextColumn::make('products_count')
                    ->label('Products')
                    ->counts('products')
                    ->badge()
                    ->color('info'),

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
            ->emptyStateHeading('No brands added yet')
            ->emptyStateDescription('Add product brands with their logos so you can assign them when adding products.');
    }

    public static function getPages(): array
    {
        return [
            'index' => Pages\ManageBrands::route('/'),
        ];
    }
}
