<?php

namespace App\Filament\Distributor\Resources;

use App\Filament\Distributor\Resources\ProductResource\Pages;
use App\Models\Brand;
use App\Models\Measurement;
use App\Models\Product;
use App\Models\ProductCategory;
use App\Support\BarcodeNormalizer;
use App\Support\Bee2BixConstants;
use App\Support\DistributorContext;
use BackedEnum;
use Filament\Actions\BulkActionGroup;
use Filament\Actions\DeleteAction;
use Filament\Actions\DeleteBulkAction;
use Filament\Actions\EditAction;
use Filament\Forms\Components\FileUpload;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Forms\Components\Toggle;
use Filament\Schemas\Components\Grid;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Components\Utilities\Get;
use Filament\Schemas\Components\Utilities\Set;
use Filament\Schemas\Schema;
use Filament\Tables;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Validation\Rules\Unique;
use UnitEnum;

class ProductResource extends DistributorResourceBase
{
    protected static ?string $model = Product::class;

    protected static string | BackedEnum | null $navigationIcon = 'heroicon-o-cube';

    protected static string | UnitEnum | null $navigationGroup = 'Product Management';

    protected static ?string $navigationLabel = 'Products';

    protected static ?int $navigationSort = 5;

    public static function form(Schema $schema): Schema
    {
        return $schema
            ->components([
                Section::make('Product Identification')
                    ->description('Enter either a Barcode or a Product Code (at least one is required).')
                    ->columns(2)
                    ->schema([
                        TextInput::make('barcode')
                            ->label('Barcode')
                            ->maxLength(80)
                            ->placeholder('Scan or type e.g., 4791000012345')
                            ->extraInputAttributes([
                                'autocomplete' => 'off',
                                'x-on:keydown.enter.prevent' => '$el.blur()',
                            ])
                            ->dehydrateStateUsing(fn (?string $state): ?string => \App\Support\BarcodeNormalizer::clean($state))
                            ->live(onBlur: true)
                            ->afterStateUpdated(function (?string $state, Set $set): void {
                                $clean = \App\Support\BarcodeNormalizer::clean($state);
                                if ($clean !== $state) {
                                    $set('barcode', $clean);
                                }
                            })
                            ->required(fn (Get $get): bool => blank($get('product_code')))
                            ->validationMessages([
                                'required' => 'Either Barcode or Product Code must be provided.',
                            ])
                            ->unique(
                                table: Product::class,
                                column: 'barcode',
                                ignoreRecord: true,
                                modifyRuleUsing: fn (Unique $rule) => $rule->where('distributor_id', DistributorContext::id()),
                            ),

                        TextInput::make('product_code')
                            ->label('Product Code')
                            ->maxLength(80)
                            ->placeholder('e.g., PRD-001')
                            ->live(onBlur: true)
                            ->required(fn (Get $get): bool => blank($get('barcode')))
                            ->validationMessages([
                                'required' => 'Either Barcode or Product Code must be provided.',
                            ])
                            ->unique(
                                table: Product::class,
                                column: 'product_code',
                                ignoreRecord: true,
                                modifyRuleUsing: fn (Unique $rule) => $rule->where('distributor_id', DistributorContext::id()),
                            ),

                        TextInput::make('name')
                            ->label('Product Name')
                            ->required()
                            ->maxLength(150)
                            ->placeholder('e.g., Highland Full Cream Milk Powder')
                            ->columnSpanFull(),

                        Select::make('product_category_id')
                            ->label('Product Category')
                            ->relationship(
                                name: 'category',
                                titleAttribute: 'name',
                                modifyQueryUsing: fn (Builder $query) => $query->forCurrentDistributor()->where('is_active', true)->orderBy('name'),
                            )
                            ->searchable()
                            ->preload()
                            ->required()
                            ->createOptionForm([
                                TextInput::make('name')
                                    ->label('Category Name')
                                    ->required()
                                    ->maxLength(100),
                                Textarea::make('description')
                                    ->rows(2),
                            ])
                            ->createOptionUsing(function (array $data): int {
                                return ProductCategory::create([
                                    'distributor_id' => DistributorContext::id(),
                                    'name' => $data['name'],
                                    'description' => $data['description'] ?? null,
                                    'is_active' => true,
                                ])->id;
                            }),

                        Select::make('brand_id')
                            ->label('Brand')
                            ->relationship(
                                name: 'brand',
                                titleAttribute: 'name',
                                modifyQueryUsing: fn (Builder $query) => $query->forCurrentDistributor()->where('is_active', true)->orderBy('name'),
                            )
                            ->searchable()
                            ->preload()
                            ->placeholder('Select brand')
                            ->createOptionForm([
                                TextInput::make('name')
                                    ->label('Brand Name')
                                    ->required()
                                    ->maxLength(120),
                                FileUpload::make('logo')
                                    ->label('Brand Logo')
                                    ->disk(\App\Support\MediaStorage::disk())
                                    ->directory('brand-logos')
                                    ->image()
                                    ->maxSize(1023)
                                    ->acceptedFileTypes(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']),
                            ])
                            ->createOptionUsing(function (array $data): int {
                                return Brand::create([
                                    'distributor_id' => DistributorContext::id(),
                                    'name' => $data['name'],
                                    'logo' => $data['logo'] ?? null,
                                    'is_active' => true,
                                ])->id;
                            }),

                        Grid::make(2)
                            ->columnSpanFull()
                            ->schema([
                                TextInput::make('product_size')
                                ->label('Product Size (Value)')
                                ->maxLength(50)
                                ->placeholder('e.g., 400, 1.5'),

                            Select::make('measurement_id')
                                ->label('Dimension')
                                ->relationship(
                                    name: 'measurement',
                                    titleAttribute: 'symbol',
                                    modifyQueryUsing: fn (Builder $query) => $query->forCurrentDistributor()->where('is_active', true)->orderBy('symbol'),
                                )
                                ->getOptionLabelFromRecordUsing(fn (Measurement $record): string => "{$record->symbol} ({$record->name})")
                                ->searchable()
                                ->preload()
                                ->createOptionForm([
                                    TextInput::make('name')
                                        ->label('Unit Name')
                                        ->required()
                                        ->maxLength(60),
                                    TextInput::make('symbol')
                                        ->label('Symbol')
                                        ->required()
                                        ->maxLength(20),
                                ])
                                ->createOptionUsing(function (array $data): int {
                                    return Measurement::create([
                                        'distributor_id' => DistributorContext::id(),
                                        'name' => $data['name'],
                                        'symbol' => $data['symbol'],
                                        'is_active' => true,
                                    ])->id;
                                }),
                        ]),
                    ]),

                Section::make('Wholesale Pricing & Inventory Settings')
                    ->description('Set how you sell this product (per Unit or per Case/Box/Bundle/Card). Also auto-updated whenever a GRN sets selling prices.')
                    ->columns(3)
                    ->schema([
                        Select::make('selling_packaging_type')
                            ->label('Selling Packaging')
                            ->options(Bee2BixConstants::PACKAGING_TYPES)
                            ->default('unit')
                            ->required()
                            ->live()
                            ->afterStateUpdated(function (?string $state, Get $get, Set $set): void {
                                $itemsPerPack = match ($state) {
                                    'unit' => 1,
                                    'dozen' => 12,
                                    default => max(1, (float) ($get('items_per_pack') ?? 1)),
                                };
                                $set('items_per_pack', $itemsPerPack);

                                $unitPrice = (float) ($get('wholesale_price') ?? 0);
                                $set('pack_selling_price', round($unitPrice * $itemsPerPack, 2));
                            }),

                        TextInput::make('items_per_pack')
                            ->label(fn (Get $get): string => ($get('selling_packaging_type') ?? 'unit') === 'unit'
                                ? 'Items / Unit'
                                : 'Items per ' . (Bee2BixConstants::PACKAGING_TYPES[$get('selling_packaging_type')] ?? 'Pack'))
                            ->numeric()
                            ->minValue(1)
                            ->default(1)
                            ->required()
                            ->readOnly(fn (Get $get): bool => ($get('selling_packaging_type') ?? 'unit') === 'unit')
                            ->live(onBlur: true)
                            ->afterStateUpdated(function ($state, Get $get, Set $set): void {
                                $itemsPerPack = max(1, (float) $state);
                                $packPrice = (float) ($get('pack_selling_price') ?? 0);
                                $unitPrice = (float) ($get('wholesale_price') ?? 0);

                                if ($packPrice > 0) {
                                    $set('wholesale_price', round($packPrice / $itemsPerPack, 2));
                                } elseif ($unitPrice > 0) {
                                    $set('pack_selling_price', round($unitPrice * $itemsPerPack, 2));
                                }
                            }),

                        TextInput::make('pack_selling_price')
                            ->label(fn (Get $get): string => 'Selling Price / ' . (Bee2BixConstants::PACKAGING_TYPES[$get('selling_packaging_type')] ?? 'Pack') . ' (LKR)')
                            ->numeric()
                            ->prefix('LKR')
                            ->minValue(0)
                            ->default(0)
                            ->visible(fn (Get $get): bool => ($get('selling_packaging_type') ?? 'unit') !== 'unit')
                            ->live(onBlur: true)
                            ->afterStateUpdated(function ($state, Get $get, Set $set): void {
                                $itemsPerPack = max(1, (float) ($get('items_per_pack') ?? 1));
                                $set('wholesale_price', round((float) $state / $itemsPerPack, 2));
                            }),

                        TextInput::make('wholesale_price')
                            ->label('Selling Price / Single Unit (LKR)')
                            ->numeric()
                            ->prefix('LKR')
                            ->minValue(0)
                            ->default(0)
                            ->required()
                            ->live(onBlur: true)
                            ->afterStateUpdated(function ($state, Get $get, Set $set): void {
                                $itemsPerPack = max(1, (float) ($get('items_per_pack') ?? 1));
                                $set('pack_selling_price', round((float) $state * $itemsPerPack, 2));
                            }),

                        TextInput::make('discount_percentage')
                            ->label('Special Discount (%)')
                            ->numeric()
                            ->suffix('%')
                            ->minValue(0)
                            ->maxValue(100)
                            ->default(0),

                        TextInput::make('reorder_level')
                            ->label('Low Stock Alert Level')
                            ->numeric()
                            ->minValue(0)
                            ->default(10),

                        Toggle::make('is_active')
                            ->label('Visible in Wholesale Catalog')
                            ->default(true)
                            ->columnSpanFull(),
                    ]),

                Section::make('Product Media & Description')
                    ->schema([
                        FileUpload::make('images')
                            ->label('Product Images (Max 4, each under 1 MB)')
                            ->disk(\App\Support\MediaStorage::disk())
                            ->directory('product-images')
                            ->image()
                            ->multiple()
                            ->reorderable()
                            ->maxFiles(4)
                            ->maxSize(1023)
                            ->acceptedFileTypes(['image/png', 'image/jpeg', 'image/webp'])
                            ->helperText('Upload up to 4 product images (PNG, JPG, WEBP). Each image must be smaller than 1 MB.'),

                        Textarea::make('description')
                            ->label('Product Description')
                            ->rows(4)
                            ->placeholder('Wholesale pack details, storage instructions, brand notes...'),
                    ]),
            ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('created_at', 'desc')
            ->searchable(false)
            ->modifyQueryUsing(function (Builder $query, $livewire): void {
                $raw = trim((string) ($livewire->searchQuery ?? ''));
                if ($raw === '') {
                    return;
                }

                $cleaned = BarcodeNormalizer::clean($raw) ?? '';
                $candidates = BarcodeNormalizer::candidates($raw);
                $like = '%' . $raw . '%';

                $query->where(function (Builder $sub) use ($like, $cleaned, $candidates): void {
                    $sub->where('name', 'like', $like)
                        ->orWhere('product_code', 'like', $like)
                        ->orWhere('barcode', 'like', $like);

                    if ($cleaned !== '') {
                        $cleanedLike = '%' . $cleaned . '%';
                        $sub->orWhere('barcode', 'like', $cleanedLike)
                            ->orWhere('product_code', 'like', $cleanedLike);
                    }

                    if (count($candidates) > 0) {
                        $sub->orWhereIn('barcode', $candidates);
                    }
                });
            })
            ->columns([
                Tables\Columns\ImageColumn::make('images')
                    ->label('Image')
                    ->disk(\App\Support\MediaStorage::disk())
                    ->circular()
                    ->stacked()
                    ->limit(2)
                    ->size(40)
                    ->defaultImageUrl(asset('images/bee2bix-logo.png')),

                Tables\Columns\TextColumn::make('name')
                    ->label('Product')
                    ->description(function (Product $record): string {
                        $ids = array_filter([
                            $record->product_code ? "Code: {$record->product_code}" : null,
                            $record->barcode ? "Barcode: {$record->barcode}" : null,
                        ]);

                        return implode(' • ', $ids);
                    })
                    ->sortable()
                    ->weight('bold')
                    ->wrap(),

                Tables\Columns\TextColumn::make('category.name')
                    ->label('Category')
                    ->badge()
                    ->color('gray')
                    ->sortable(),

                Tables\Columns\TextColumn::make('brand.name')
                    ->label('Brand')
                    ->badge()
                    ->color('info')
                    ->placeholder('—')
                    ->sortable(),

                Tables\Columns\TextColumn::make('size_with_dimension')
                    ->label('Size / Dim.')
                    ->placeholder('—'),

                Tables\Columns\TextColumn::make('wholesale_price')
                    ->label('Wholesale Price')
                    ->state(function (Product $record): string {
                        if (($record->selling_packaging_type ?? 'unit') !== 'unit' && (float) $record->pack_selling_price > 0) {
                            $label = Bee2BixConstants::PACKAGING_TYPES[$record->selling_packaging_type] ?? ucfirst((string) $record->selling_packaging_type);
                            $items = rtrim(rtrim(number_format((float) ($record->items_per_pack ?: 1), 2, '.', ''), '0'), '.');

                            return 'LKR ' . number_format((float) $record->pack_selling_price, 2) . " / {$label} ({$items})";
                        }

                        return 'LKR ' . number_format((float) $record->wholesale_price, 2) . ' / Unit';
                    })
                    ->description(function (Product $record): ?string {
                        $parts = [];
                        if (($record->selling_packaging_type ?? 'unit') !== 'unit' && (float) $record->wholesale_price > 0) {
                            $parts[] = 'LKR ' . number_format((float) $record->wholesale_price, 2) . ' / unit';
                        }
                        if ((float) $record->discount_percentage > 0) {
                            $parts[] = 'Disc: ' . rtrim(rtrim(number_format((float) $record->discount_percentage, 2, '.', ''), '0'), '.') . '%';
                        }

                        return count($parts) > 0 ? implode(' • ', $parts) : null;
                    })
                    ->weight('bold')
                    ->sortable(),

                Tables\Columns\TextColumn::make('stock_quantity')
                    ->label('Stock')
                    ->badge()
                    ->formatStateUsing(fn ($state): string => rtrim(rtrim(number_format((float) $state, 2), '0'), '.'))
                    ->color(fn (Product $record): string => match (true) {
                        (float) $record->stock_quantity <= 0 => 'danger',
                        (float) $record->stock_quantity <= (float) $record->reorder_level => 'warning',
                        default => 'success',
                    })
                    ->sortable(),

                Tables\Columns\IconColumn::make('is_active')
                    ->label('Active')
                    ->boolean()
                    ->sortable(),
            ])
            ->filters([
                SelectFilter::make('product_category_id')
                    ->label('Category')
                    ->relationship(
                        name: 'category',
                        titleAttribute: 'name',
                        modifyQueryUsing: fn (Builder $query) => $query->forCurrentDistributor(),
                    ),
                SelectFilter::make('brand_id')
                    ->label('Brand')
                    ->relationship(
                        name: 'brand',
                        titleAttribute: 'name',
                        modifyQueryUsing: fn (Builder $query) => $query->forCurrentDistributor(),
                    ),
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
            ->emptyStateHeading('No products in catalog yet')
            ->emptyStateDescription('Add wholesale products with Barcode or Product Code, dimensions, prices, and up to 4 images.');
    }

    public static function getPages(): array
    {
        return [
            'index' => Pages\ListProducts::route('/'),
            'create' => Pages\CreateProduct::route('/create'),
            'edit' => Pages\EditProduct::route('/{record}/edit'),
        ];
    }
}
