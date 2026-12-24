@php
    $registration = $getRecord()->fresh(['competition.requirements', 'members', 'documents.member']);
@endphp

<div class="collectiva-wizard-documents">
    @include('filament.participant.resources.registration-resource.pages.document-fields', [
        'registration' => $registration,
        'inWizard' => true,
    ])
</div>
