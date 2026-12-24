<!doctype html>
<html lang="id">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex">
    <title>{{ $code }} · {{ $title }} | PLAI COLLECTIVA</title>
    <style>
        :root { color-scheme: light; font-family: system-ui, sans-serif; color: #37265f; background: #e6e1f5; }
        * { box-sizing: border-box; }
        body { margin: 0; padding: 1.25rem; min-height: 100svh; display: grid; place-items: center; }
        main { width: min(100%, 38rem); background: #fff; padding: clamp(1.5rem, 6vw, 4rem); border-top: .5rem solid #fbb83b; }
        header { display: flex; align-items: center; gap: .6rem; font-weight: 750; }
        img { width: 3rem; height: 3rem; object-fit: contain; }
        .code { margin: 2rem 0 .25rem; font-size: 1rem; font-weight: 750; letter-spacing: .08em; }
        h1 { font-size: clamp(2rem, 6vw, 3.6rem); line-height: 1.06; letter-spacing: -.04em; margin: 0; }
        p { color: #22353b; line-height: 1.6; }
        a { display: inline-block; background: #37265f; color: white; padding: .8rem 1.2rem; font-weight: 650; text-decoration: none; }
        a:hover { text-decoration: underline; }
        a:focus-visible { outline: 3px solid #5b4b9a; outline-offset: 4px; }
    </style>
</head>
<body>
    <main>
        <header><img src="/images/plai-logo-160.webp" width="48" height="48" alt="PLAI"> COLLECTIVA</header>
        <p class="code">{{ $code }}</p>
        <h1>{{ $title }}</h1>
        <p>{{ $detail }}</p>
        <a href="/">Kembali ke beranda</a>
    </main>
</body>
</html>
