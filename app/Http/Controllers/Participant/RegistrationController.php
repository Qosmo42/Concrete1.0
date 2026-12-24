<?php

namespace App\Http\Controllers\Participant;

use App\Actions\Registrations\SaveRegistrationIdentity;
use App\Actions\Registrations\StartRegistration;
use App\Actions\Registrations\SubmitRegistration;
use App\Enums\RegistrationStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\Participant\UpdateRegistrationRequest;
use App\Models\Competition;
use App\Models\Registration;
use App\Models\RegistrationDocument;
use App\Models\RegistrationMember;
use App\Models\User;
use App\Services\RegistrationAvailability;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class RegistrationController extends Controller
{
    public function index(Request $request, RegistrationAvailability $availability): Response
    {
        $this->authorize('viewAny', Registration::class);

        $registrations = Registration::query()
            ->where('user_id', $request->user()->id)
            ->retentionAccessible()
            ->with([
                'competition:id,event_id,name,slug,status,registration_type,registration_fee_idr,quota_policy,team_size_configured,minimum_members_configured,eligibility_configured,eligible_school_levels,duplicate_registration_policy,registration_requirements_confirmed,maximum_members_includes_leader,substitute_limit,substitutes_required,substitute_documents_required,teacher_advisor_required,game_id_required,server_zone_id_required,instrument_roles_required,registration_enabled,registration_opens_at,registration_closes_at,quota,minimum_members,maximum_members',
                'competition.event:id,name,slug,year,status,published_at,officially_closed_at,end_at,registration_privacy_approved',
                'competition.requirements:id,competition_id,name,type,applies_to,is_required,allowed_mime_types,maximum_file_size_kb,group_key,group_option,group_part',
            ])
            ->latest('updated_at')
            ->get(['id', 'competition_id', 'registration_code', 'team_name', 'status', 'submitted_at', 'created_at', 'updated_at'])
            ->map(fn (Registration $registration): array => $this->summary($registration, $availability))
            ->all();

        return Inertia::render('participant/registrations/Index', ['registrations' => $registrations]);
    }

    public function start(Request $request, Competition $competition, RegistrationAvailability $availability): Response
    {
        $this->authorize('create', Registration::class);
        $competition->loadMissing('event');
        $result = $availability->forCompetition($competition);
        $existingRegistration = Registration::query()
            ->where('user_id', $request->user()->id)
            ->whereHas('competition', fn ($query) => $query->where('event_id', $competition->event_id))
            ->orderBy('id')
            ->first(['id', 'competition_id']);

        return Inertia::render('participant/registrations/Start', [
            'competition' => [
                'id' => $competition->id,
                'name' => $competition->name,
                'slug' => $competition->slug,
                'eventYear' => $competition->event?->year,
                'registrationType' => $competition->registration_type?->value,
            ],
            'availability' => $result,
            'existingRegistration' => $existingRegistration ? [
                'id' => $existingRegistration->id,
                'sameCompetition' => $existingRegistration->competition_id === $competition->id,
            ] : null,
        ]);
    }

    public function store(Request $request, Competition $competition, StartRegistration $start): RedirectResponse
    {
        $this->authorize('create', Registration::class);
        $user = $request->user();
        abort_unless($user instanceof User, 403);

        $registration = $start->handle($user, $competition, $request->boolean('school_consent_confirmed'));

        return to_route('participant.registrations.edit', $registration)
            ->with('status', 'Draf pendaftaran tersimpan. Lengkapi data peserta sebelum mengirim.');
    }

    public function show(Registration $registration, RegistrationAvailability $availability): Response
    {
        $this->authorize('view', $registration);
        $registration->load(['competition.event', 'members', 'documents.requirement', 'statusHistory']);
        $availabilityState = $availability->forCompetition($registration->competition);

        return Inertia::render('participant/registrations/Show', [
            'registration' => [
                ...$this->detail($registration, $availabilityState),
                'statusHistory' => $registration->statusHistory->map(fn ($item): array => [
                    'status' => $item->to_status,
                    'at' => $item->created_at->format(DATE_ATOM),
                    'note' => $item->participant_visible_note,
                ])->all(),
            ],
            'requirements' => $this->requirements($registration->competition),
            'editable' => $this->isEditable($registration) && $availabilityState['available'],
            'availability' => $availabilityState,
        ]);
    }

    public function edit(Registration $registration, RegistrationAvailability $availability): Response
    {
        $this->authorize('update', $registration);
        $registration->load(['competition.event', 'members', 'documents.requirement']);
        $availabilityState = $availability->forCompetition($registration->competition);

        return Inertia::render('participant/registrations/Edit', [
            'registration' => $this->detail($registration, $availabilityState),
            'availability' => $availabilityState,
            'requirements' => $registration->competition->requirements()
                ->where('type', 'document')
                ->orderBy('sort_order')
                ->get(['id', 'name', 'description', 'applies_to', 'is_required', 'allowed_mime_types', 'maximum_file_size_kb', 'group_key', 'group_option', 'group_part'])
                ->map(fn ($requirement): array => [
                    'id' => $requirement->id,
                    'name' => $requirement->name,
                    'description' => $requirement->description,
                    'scope' => $requirement->applies_to->value,
                    'required' => $requirement->is_required,
                    'maximumFileSizeKb' => $requirement->maximum_file_size_kb,
                    'allowedMimeTypes' => $requirement->allowed_mime_types ?? [],
                    'groupKey' => $requirement->group_key,
                    'groupOption' => $requirement->group_option,
                    'groupPart' => $requirement->group_part,
                ])->all(),
        ]);
    }

    public function update(UpdateRegistrationRequest $request, Registration $registration, SaveRegistrationIdentity $save): RedirectResponse
    {
        $user = $request->user();
        abort_unless($user instanceof User, 403);
        $save->handle($user, $registration, $request->validated());

        return back()->with('status', 'Data pendaftaran tersimpan.');
    }

    public function review(Registration $registration, RegistrationAvailability $availability): Response
    {
        $this->authorize('view', $registration);
        $registration->load(['competition.event', 'members', 'documents.requirement']);
        $availabilityState = $availability->forCompetition($registration->competition);

        return Inertia::render('participant/registrations/Review', [
            'registration' => $this->detail($registration, $availabilityState),
            'editable' => $this->isEditable($registration) && $availabilityState['available'],
            'availability' => $availabilityState,
        ]);
    }

    public function submit(Request $request, Registration $registration, SubmitRegistration $submit): RedirectResponse
    {
        $this->authorize('submit', $registration);
        $submitted = $submit->handle($registration, $request->boolean('competitionAgreement'));

        return to_route('participant.registrations.show', $submitted)
            ->with('status', 'Pendaftaran berhasil dikirim dan menunggu verifikasi penyelenggara.');
    }

    /** @return array<string, mixed> */
    private function summary(Registration $registration, RegistrationAvailability $availability): array
    {
        $availabilityState = $availability->forCompetition($registration->competition);
        $editableStatus = $this->isEditable($registration);

        return [
            'id' => $registration->id,
            'code' => $registration->registration_code,
            'teamName' => $registration->team_name,
            'status' => $registration->status->value,
            'submittedAt' => $registration->submitted_at?->format(DATE_ATOM),
            'updatedAt' => $registration->updated_at?->format(DATE_ATOM),
            'canContinue' => $editableStatus && $availabilityState['available'],
            'actionBlockedReason' => $editableStatus && ! $availabilityState['available'] ? $availabilityState['reason'] : null,
            'competition' => ['name' => $registration->competition->name, 'slug' => $registration->competition->slug],
            'eventYear' => $registration->competition->event->year,
        ];
    }

    /** @return array<string, mixed> */
    /** @param array{available: bool, status: string, reason: ?string} $availability
     * @return array<string, mixed>
     */
    private function detail(Registration $registration, array $availability): array
    {
        return [
            'id' => $registration->id,
            'code' => $registration->registration_code,
            'teamName' => $registration->team_name,
            'status' => $registration->status->value,
            'submittedAt' => $registration->submitted_at?->format(DATE_ATOM),
            'updatedAt' => $registration->updated_at?->format(DATE_ATOM),
            'eventYear' => $registration->competition->event->year,
            'canContinue' => $this->isEditable($registration) && $availability['available'],
            'actionBlockedReason' => $this->isEditable($registration) && ! $availability['available'] ? $availability['reason'] : null,
            'contactEmail' => $registration->contact_email,
            'contactPhone' => $registration->contact_phone,
            'schoolName' => $registration->school_name,
            'province' => $registration->province,
            'regencyCity' => $registration->regency_city,
            'reviewNotes' => $registration->status === RegistrationStatus::RevisionRequired ? $registration->review_notes : null,
            'registrationClosesAt' => $registration->competition->registration_closes_at?->format(DATE_ATOM),
            'revisionDeadlineAt' => $registration->competition->revision_deadline_at?->format(DATE_ATOM),
            'members' => $registration->members->map(fn (RegistrationMember $member): array => [
                'id' => $member->id,
                'fullName' => $member->full_name,
                'schoolName' => $member->school_name,
                'schoolLevel' => $member->school_level?->value,
                'nisn' => $member->nisn,
                'nip' => $member->nip,
                'gameId' => $member->game_id,
                'gameServerId' => $member->game_server_id,
                'instrumentRoles' => $member->instrument_roles ?? [],
                'role' => $member->member_role->value,
            ])->all(),
            'documents' => $registration->documents->map(fn (RegistrationDocument $document): array => [
                'id' => $document->id,
                'requirementId' => $document->competition_requirement_id,
                'requirementName' => $document->requirement->name,
                'memberId' => $document->registration_member_id,
                'filename' => $document->original_filename,
                'mimeType' => $document->mime_type,
                'fileSize' => $document->file_size,
                'uploadedAt' => $document->uploaded_at?->format(DATE_ATOM) ?? $document->created_at?->format(DATE_ATOM),
                'securityStatus' => $document->security_status,
                'uploadStatus' => $document->upload_status,
                'reviewStatus' => $document->review_status,
            ])->all(),
            'competition' => [
                'name' => $registration->competition->name,
                'slug' => $registration->competition->slug,
                'registrationType' => $registration->competition->registration_type?->value,
                'minimumMembers' => $registration->competition->minimum_members,
                'maximumMembers' => $registration->competition->maximum_members,
                'maximumIncludesLeader' => $registration->competition->maximum_members_includes_leader,
                'substituteLimit' => $registration->competition->substitute_limit,
                'substitutesRequired' => $registration->competition->substitutes_required,
                'advisorRequired' => $registration->competition->teacher_advisor_required,
                'gameIdRequired' => $registration->competition->game_id_required,
                'serverZoneIdRequired' => $registration->competition->server_zone_id_required,
                'instrumentRolesRequired' => $registration->competition->instrument_roles_required,
                'registrationFeeIdr' => $registration->competition->registration_fee_idr,
                'quotaPolicy' => $registration->competition->quota_policy,
            ],
        ];
    }

    /** @return list<array{id: int, name: string, scope: string, required: bool}> */
    private function requirements(Competition $competition): array
    {
        $rows = $competition->requirements()
            ->where('type', 'document')
            ->orderBy('sort_order')
            ->get(['id', 'name', 'applies_to', 'is_required', 'maximum_file_size_kb', 'allowed_mime_types', 'group_key', 'group_option', 'group_part'])
            ->map(fn ($requirement): array => [
                'id' => $requirement->id,
                'name' => $requirement->name,
                'scope' => $requirement->applies_to->value,
                'required' => $requirement->is_required,
                'maximumFileSizeKb' => $requirement->maximum_file_size_kb,
                'allowedMimeTypes' => $requirement->allowed_mime_types ?? [],
                'groupKey' => $requirement->group_key,
                'groupOption' => $requirement->group_option,
                'groupPart' => $requirement->group_part,
            ])
            ->all();

        return array_values($rows);
    }

    private function isEditable(Registration $registration): bool
    {
        return $registration->status === RegistrationStatus::Draft
            || ($registration->status === RegistrationStatus::RevisionRequired
                && $registration->competition->revision_deadline_at !== null
                && $registration->competition->revision_deadline_at->isFuture());
    }
}
