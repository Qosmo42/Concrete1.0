<!DOCTYPE html>
<html lang="id">
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
        <meta name="theme-color" content="#FFF7EC">
        <title>{{ $policy['title'] }} | HAI+</title>
        @fonts('plus-jakarta-sans')
        @vite(['resources/css/app.css'])
    </head>
    <body>
        <main id="main-content" class="member-shell page-content">
            <header class="stack">
                <span class="brand" translate="no">HAI<span class="brand-plus">+</span></span>
                <h1>{{ $policy['title'] }}</h1>
            </header>

            @foreach ($policy['paragraphs'] ?? [] as $paragraph)
                <p>{{ $paragraph }}</p>
            @endforeach
            @if (!empty($policy['rights']))
                <ol>
                    @foreach ($policy['rights'] as $right)
                        <li>{{ $right }}</li>
                    @endforeach
                </ol>
            @endif
            @foreach ($policy['sections'] ?? [] as $section)
                <section class="panel stack">
                    <h2>{{ $section['heading'] }}</h2>
                    <p>{{ $section['body'] }}</p>
                </section>
            @endforeach

            <div class="state-actions">
                <a class="button button--primary" href="/register">Kembali ke pendaftaran</a>
                <a class="button button--secondary" href="/login">Ke halaman masuk</a>
            </div>
        </main>
    </body>
</html>
