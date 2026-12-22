<?php

namespace App\Livewire\Admin;

use App\Models\Toko;
use Illuminate\Support\Facades\Gate;
use Illuminate\View\View;
use Livewire\Component;
use Livewire\WithPagination;

class TokoTable extends Component
{
    use WithPagination;

    public function approve(int $id): void
    {
        $this->setStatus($id, Toko::STATUS_APPROVED);
    }

    public function reject(int $id): void
    {
        $this->setStatus($id, Toko::STATUS_REJECTED);
    }

    public function render(): View
    {
        abort_unless(auth('web')->user()?->isAdmin(), 403);

        return view('admin.toko.table', [
            'toko' => Toko::query()->with('user:id,nama')->latest('id')->paginate(15),
        ]);
    }

    private function setStatus(int $id, string $status): void
    {
        $admin = auth('web')->user();
        abort_unless($admin?->isAdmin(), 403);

        $toko = Toko::findOrFail($id);
        Gate::forUser($admin)->authorize('approve', $toko);
        $toko->update(['status' => $status]);
    }
}
