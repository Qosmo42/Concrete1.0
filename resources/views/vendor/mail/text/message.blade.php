<x-mail::layout>
<x-slot:header>
<x-mail::header :url="config('app.url')">
PLAI COLLECTIVA 2027
</x-mail::header>
</x-slot:header>

{{ $slot }}

@isset($subcopy)
<x-slot:subcopy>
<x-mail::subcopy>
{{ $subcopy }}
</x-mail::subcopy>
</x-slot:subcopy>
@endisset

<x-slot:footer>
<x-mail::footer>
Politeknik Artificial Intelligence Budi Mulia Dua
Kebijakan Privasi: {{ rtrim(config('app.url'), '/') }}/privacy-policy
Ketentuan Layanan: {{ rtrim(config('app.url'), '/') }}/terms-of-service
</x-mail::footer>
</x-slot:footer>
</x-mail::layout>
