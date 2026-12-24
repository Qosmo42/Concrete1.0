<script>
    (() => {
        const validModes = ['light', 'dark', 'system'];
        const previous = localStorage.getItem('appearance');
        if (!localStorage.getItem('filament:theme:mode') && validModes.includes(previous)) {
            localStorage.setItem('filament:theme:mode', previous);
        }

        if (window.collectivaAppearanceBridgeInstalled) return;
        window.collectivaAppearanceBridgeInstalled = true;
        document.addEventListener('theme-changed', (event) => {
            const mode = event.detail;
            if (!validModes.includes(mode)) return;
            localStorage.setItem('appearance', mode);
            document.cookie = `appearance=${mode};path=/;max-age=31536000;SameSite=Lax`;
        });
    })();
</script>
