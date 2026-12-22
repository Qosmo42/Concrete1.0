export function navigate(path) {
    window.dispatchEvent(new CustomEvent('hai:navigate', { detail: path }));
}

export function replaceRoute(path) {
    history.replaceState(history.state, '', path);
}
