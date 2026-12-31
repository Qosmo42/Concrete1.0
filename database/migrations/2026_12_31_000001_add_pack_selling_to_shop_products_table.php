<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('shop_products', function (Blueprint $table): void {
            $table->boolean('allow_pack_sale')->default(false)->after('sub_unit_discount');
            $table->string('pack_name', 40)->nullable()->after('allow_pack_sale');
            $table->decimal('units_per_pack', 10, 2)->default(1)->after('pack_name');
            $table->decimal('pack_retail_price', 12, 2)->default(0)->after('units_per_pack');
            $table->decimal('pack_discount', 12, 2)->default(0)->after('pack_retail_price');
        });

        Schema::table('shop_sale_items', function (Blueprint $table): void {
            $table->boolean('sold_as_pack')->default(false)->after('sold_as_sub_unit');
        });

        // Auto-backfill existing shop products linked to distributor products packaged in Box/Case/Bundle/Pack
        $links = DB::table('shop_product_links')
            ->join('products', 'products.id', '=', 'shop_product_links.distributor_product_id')
            ->join('shop_products', 'shop_products.id', '=', 'shop_product_links.shop_product_id')
            ->where('products.selling_packaging_type', '!=', 'unit')
            ->whereNotNull('products.selling_packaging_type')
            ->where('products.items_per_pack', '>', 1)
            ->where('shop_products.allow_sub_unit_sale', false)
            ->where('shop_products.allow_pack_sale', false)
            ->select(
                'shop_products.id as shop_product_id',
                'shop_products.base_unit_label',
                'shop_products.retail_price',
                'products.selling_packaging_type',
                'products.items_per_pack',
            )
            ->get();

        foreach ($links as $row) {
            $packType = trim((string) $row->selling_packaging_type);
            if ($packType === '' || strtolower($packType) === 'unit') {
                continue;
            }
            $packName = ucfirst(strtolower($packType));
            $itemsPerPack = max(2.0, round((float) $row->items_per_pack, 2));
            $unitRetail = (float) $row->retail_price;
            $defaultPackRetail = $unitRetail > 0 ? round($unitRetail * $itemsPerPack, 2) : 0.0;

            $updates = [
                'allow_pack_sale' => true,
                'pack_name' => $packName,
                'units_per_pack' => $itemsPerPack,
                'pack_retail_price' => $defaultPackRetail,
            ];

            // If base_unit_label was accidentally set to the packaging type (e.g. "box"), reset to Unit
            if (empty($row->base_unit_label) || strtolower(trim((string) $row->base_unit_label)) === strtolower($packName)) {
                $updates['base_unit_label'] = 'Unit';
            }

            DB::table('shop_products')
                ->where('id', $row->shop_product_id)
                ->update($updates);
        }
    }

    public function down(): void
    {
        Schema::table('shop_sale_items', function (Blueprint $table): void {
            $table->dropColumn('sold_as_pack');
        });

        Schema::table('shop_products', function (Blueprint $table): void {
            $table->dropColumn([
                'allow_pack_sale',
                'pack_name',
                'units_per_pack',
                'pack_retail_price',
                'pack_discount',
            ]);
        });
    }
};
