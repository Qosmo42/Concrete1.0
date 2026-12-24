@if ($photoUrl)
    <img class="collectiva-profile-avatar" src="{{ $photoUrl }}" alt="Pas foto {{ auth()->user()->name }}" />
@else
    <div class="collectiva-profile-avatar" aria-hidden="true">{{ mb_strtoupper(mb_substr(auth()->user()->name, 0, 1)) }}</div>
@endif
