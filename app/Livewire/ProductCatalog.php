<?php

namespace App\Livewire;

use App\Models\Kategori;
use App\Support\StorefrontProducts;
use Livewire\Attributes\Url;
use Livewire\Component;
use Livewire\WithPagination;

class ProductCatalog extends Component
{
    use WithPagination;

    public string $search = '';
    #[Url(as: 'kategori')]
    public string $category = '';
    public string $minPrice = '';
    public string $maxPrice = '';

    public function updating(string $property): void
    {
        if (in_array($property, ['search', 'category', 'minPrice', 'maxPrice'], true)) {
            $this->resetPage();
        }
    }

    public function render()
    {
        $products = StorefrontProducts::query()->with('toko');
        if (($search = trim($this->search)) !== '') {
            $products->where('nama_produk', 'like', '%'.$search.'%');
        }
        if ($this->category !== '') {
            $products->whereHas('kategori', fn ($query) => $query->where('slug', $this->category));
        }
        foreach (['>=' => $this->minPrice, '<=' => $this->maxPrice] as $operator => $price) {
            if (is_numeric($price) && is_finite((float) $price) && $price >= 0) {
                $products->where('harga', $operator, (float) $price);
            }
        }

        return view('livewire.product-catalog', [
            'categories' => Kategori::orderBy('nama_kategori')->get(['nama_kategori', 'slug']),
            'products' => $products->latest('id')->paginate(12),
        ]);
    }
}
