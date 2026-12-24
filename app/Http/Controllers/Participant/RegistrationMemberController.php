<?php

namespace App\Http\Controllers\Participant;

use App\Actions\Registrations\ManageRegistrationMember;
use App\Http\Controllers\Controller;
use App\Http\Requests\Participant\StoreRegistrationMemberRequest;
use App\Http\Requests\Participant\UpdateRegistrationMemberRequest;
use App\Models\Registration;
use App\Models\RegistrationMember;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

class RegistrationMemberController extends Controller
{
    public function store(StoreRegistrationMemberRequest $request, Registration $registration, ManageRegistrationMember $members): RedirectResponse
    {
        $members->create($request->user(), $registration, $request->validated());

        return back()->with('status', 'Anggota berhasil ditambahkan.');
    }

    public function update(UpdateRegistrationMemberRequest $request, Registration $registration, RegistrationMember $member, ManageRegistrationMember $members): RedirectResponse
    {
        $members->update($request->user(), $registration, $member, $request->validated());

        return back()->with('status', 'Data anggota berhasil diperbarui.');
    }

    public function destroy(Request $request, Registration $registration, RegistrationMember $member, ManageRegistrationMember $members): RedirectResponse
    {
        $members->delete($request->user(), $registration, $member);

        return back()->with('status', 'Anggota berhasil dihapus.');
    }
}
