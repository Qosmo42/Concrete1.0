<?php

namespace App\Actions\Content;

use App\Enums\RequirementScope;
use App\Enums\RequirementType;
use App\Models\AdminAudit;
use App\Models\Competition;
use App\Models\CompetitionRequirement;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ManageRequirement
{
    /** @param array<string, mixed> $input */
    public function create(User $actor, array $input): CompetitionRequirement
    {
        Gate::forUser($actor)->authorize('create', CompetitionRequirement::class);
        $data = $this->validate($input);

        return DB::transaction(function () use ($actor, $data): CompetitionRequirement {
            $item = CompetitionRequirement::create($data);
            $this->audit($actor, 'requirement.created', $item);

            return $item;
        }, attempts: 3);
    }

    /** @param array<string, mixed> $input */
    public function update(User $actor, Competition $competition, CompetitionRequirement $requirement, array $input): void
    {
        abort_unless($requirement->competition_id === $competition->id, 404);
        Gate::forUser($actor)->authorize('update', $competition);
        Gate::forUser($actor)->authorize('update', $requirement);
        $data = $this->validate($input, $competition->id);
        DB::transaction(function () use ($actor, $competition, $requirement, $data): void {
            $locked = CompetitionRequirement::query()->lockForUpdate()->findOrFail($requirement->id);
            if ($locked->documents()->exists()) {
                abort_if($locked->type->value !== $data['type'] || $locked->applies_to->value !== $data['applies_to'] || $locked->allowed_mime_types !== $data['allowed_mime_types'] || $locked->group_key !== $data['group_key'] || $locked->group_option !== $data['group_option'] || $locked->group_part !== $data['group_part'], 422, 'Tipe, cakupan, format, atau grup tidak dapat diubah setelah dokumen peserta terhubung.');
            }
            $changedGroup = $locked->group_key !== $data['group_key'] || $locked->group_option !== $data['group_option'] || $locked->group_part !== $data['group_part'];
            $affectedGroup = $locked->group_key ?? $data['group_key'];
            if ($changedGroup && $affectedGroup !== null && CompetitionRequirement::query()->where('competition_id', $competition->id)->where('group_key', $affectedGroup)->whereHas('documents')->exists()) {
                abort(422, 'Grup alternatif tidak dapat diubah setelah ada dokumen peserta pada grup tersebut.');
            }
            $locked->fill($data)->save();
            $this->audit($actor, 'requirement.updated', $locked);
        }, attempts: 3);
    }

    /** @param array<string, mixed> $input
     * @return array<string, mixed>
     */
    private function validate(array $input, ?int $fixedCompetition = null): array
    {
        $data = Validator::make($input, [
            'competition_id' => [$fixedCompetition ? 'prohibited' : 'required', 'nullable', 'integer', 'exists:competitions,id'],
            'name' => ['required', 'string', 'max:160'],
            'description' => ['nullable', 'string', 'max:5000'],
            'type' => ['required', Rule::enum(RequirementType::class)],
            'applies_to' => ['required', Rule::enum(RequirementScope::class)],
            'is_required' => ['required', 'boolean'],
            'allowed_mime_types' => ['nullable', 'array', 'max:5'],
            'allowed_mime_types.*' => ['string', Rule::in(['application/pdf', 'image/jpeg', 'image/png', 'video/mp4', 'video/quicktime'])],
            'maximum_file_size_kb' => ['nullable', 'integer', 'min:1', 'max:512000'],
            'sort_order' => ['required', 'integer', 'min:0', 'max:32767'],
            'group_key' => ['nullable', 'string', 'max:80', 'alpha_dash'],
            'group_option' => ['nullable', 'string', Rule::in(['combined', 'separate'])],
            'group_part' => ['nullable', 'string', Rule::in(['combined', 'pact', 'ai_usage_log'])],
        ])->validate();
        $data['group_key'] = $data['group_key'] ?? null;
        $data['group_option'] = $data['group_option'] ?? null;
        $data['group_part'] = $data['group_part'] ?? null;
        $presentGroupFields = count(array_filter([$data['group_key'], $data['group_option'], $data['group_part']], fn ($value): bool => $value !== null));
        if ($presentGroupFields !== 0 && $presentGroupFields !== 3) {
            throw ValidationException::withMessages(['group_key' => 'Isi semua kolom grup atau kosongkan semuanya.']);
        }
        if (($data['group_option'] === 'combined' && $data['group_part'] !== 'combined') || ($data['group_option'] === 'separate' && ! in_array($data['group_part'], ['pact', 'ai_usage_log'], true))) {
            throw ValidationException::withMessages(['group_part' => 'Bagian dokumen tidak sesuai dengan opsi gabungan atau terpisah.']);
        }
        $data['competition_id'] = $fixedCompetition ?? $data['competition_id'];
        if ($data['type'] !== RequirementType::Document->value) {
            $data['allowed_mime_types'] = null;
            $data['maximum_file_size_kb'] = null;
            $data['group_key'] = null;
            $data['group_option'] = null;
            $data['group_part'] = null;
        }

        return $data;
    }

    private function audit(User $actor, string $action, CompetitionRequirement $item): void
    {
        AdminAudit::create(['user_id' => $actor->id, 'action' => $action, 'subject_type' => CompetitionRequirement::class, 'subject_id' => $item->id]);
    }
}
