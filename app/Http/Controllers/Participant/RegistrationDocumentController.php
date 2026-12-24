<?php

namespace App\Http\Controllers\Participant;

use App\Enums\MemberRole;
use App\Enums\RequirementScope;
use App\Enums\RequirementType;
use App\Http\Controllers\Controller;
use App\Http\Requests\Participant\UploadRegistrationDocumentRequest;
use App\Models\CompetitionRequirement;
use App\Models\Registration;
use App\Services\Documents\RegistrationDocumentManager;
use App\Services\RegistrationAvailability;
use Illuminate\Http\RedirectResponse;
use Illuminate\Validation\ValidationException;

class RegistrationDocumentController extends Controller
{
    public function store(UploadRegistrationDocumentRequest $request, Registration $registration, RegistrationAvailability $availability, RegistrationDocumentManager $documents): RedirectResponse
    {
        $registration->loadMissing('competition.event');
        $this->authorize('update', $registration);
        $result = $availability->forCompetition($registration->competition);
        if (! $result['available']) {
            throw ValidationException::withMessages(['registration' => $result['reason']]);
        }

        $requirement = CompetitionRequirement::query()
            ->where('competition_id', $registration->competition_id)
            ->whereKey($request->validated('requirementId'))
            ->where('type', RequirementType::Document->value)
            ->firstOrFail();

        $member = null;
        if ($requirement->applies_to !== RequirementScope::Registration) {
            $memberId = $request->validated('memberId');
            if ($memberId === null) {
                throw ValidationException::withMessages(['memberId' => 'Pilih peserta yang terkait dengan dokumen ini.']);
            }
            $member = $registration->members()->whereKey($memberId)->firstOrFail();
            $allowedRoles = [];
            if (in_array($requirement->applies_to, [RequirementScope::Member, RequirementScope::Participant], true)) {
                $allowedRoles = [MemberRole::Leader, MemberRole::Member];
            } elseif ($requirement->applies_to === RequirementScope::Advisor) {
                $allowedRoles = [MemberRole::Advisor];
            } elseif ($requirement->applies_to === RequirementScope::Substitute) {
                $allowedRoles = [MemberRole::Substitute];
            }
            if (! in_array($member->member_role, $allowedRoles, true)) {
                throw ValidationException::withMessages(['memberId' => 'Peserta yang dipilih tidak sesuai cakupan persyaratan.']);
            }
        } elseif ($request->filled('memberId')) {
            throw ValidationException::withMessages(['memberId' => 'Dokumen ini berlaku untuk pendaftaran, bukan peserta tertentu.']);
        }

        $file = $request->file('file');
        $document = $documents->finalize($registration, $requirement, $member, $file->getRealPath() ?: '', $file->getClientOriginalName(), $request->user()->id);
        $message = $document->security_status === 'clean'
            ? 'Berkas berhasil diunggah dan lolos pemeriksaan keamanan.'
            : 'Berkas tersimpan secara privat dan dikarantina. Akses tetap terkunci sampai pemeriksaan keamanan tersedia.';

        return back()->with('status', $message);
    }
}
