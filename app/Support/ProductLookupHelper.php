<?php

namespace App\Support;

use App\Models\Product;
use Filament\Schemas\Components\Utilities\Set;

final class ProductLookupHelper
{
    public static function fillByBarcode(?string $barcode, Set $set): void
    {
        $clean = BarcodeNormalizer::clean($barcode);
        if ($clean === null) {
            return;
        }

        $set('barcode', $clean);

        $candidates = BarcodeNormalizer::candidates($clean);
        $product = Product::forCurrentDistributor()
            ->with('measurement')
            ->whereIn('barcode', $candidates)
            ->first();

        if ($product) {
            self::applyProductToRow($product, $set);
        }
    }

    public static function fillByProductCode(?string $productCode, Set $set): void
    {
        $code = trim((string) $productCode);
        if ($code === '') {
            return;
        }

        $product = Product::forCurrentDistributor()
            ->with('measurement')
            ->where('product_code', $code)
            ->first();

        if ($product) {
            self::applyProductToRow($product, $set);
        }
    }

    public static function fillByProductId(mixed $productId, Set $set): void
    {
        if (blank($productId)) {
            return;
        }

        $product = Product::forCurrentDistributor()
            ->with('measurement')
            ->find($productId);

        if ($product) {
            self::applyProductToRow($product, $set);
        }
    }

    private static function applyProductToRow(Product $product, Set $set): void
    {
        $set('product_id', $product->id);
        $set('barcode', $product->barcode);
        $set('product_code', $product->product_code);
        $set('product_name', $product->name);
        $set('product_size', $product->product_size);
        $set('measurement_label', $product->measurement?->symbol ?? '');

        if ((float) $product->wholesale_price > 0) {
            $set('selling_unit_price', (float) $product->wholesale_price);
        }
        if ((float) $product->pack_selling_price > 0) {
            $set('selling_pack_price', (float) $product->pack_selling_price);
        }
    }
}
