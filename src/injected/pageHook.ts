declare global {
  interface Window {
    __bugsnapQaPageHookInstalled?: boolean;
  }
}

export {};

if (!window.__bugsnapQaPageHookInstalled) {
  window.__bugsnapQaPageHookInstalled = true;

  const postNetworkError = (
    method: string,
    url: string,
    status: number,
    durationMs: number
  ): void => {
    const targetOrigin = window.location.origin === "null" ? "*" : window.location.origin;
    window.postMessage(
      {
        source: "bugsnap-qa-page-hook",
        type: "NETWORK_ERROR",
        payload: {
          timestamp: new Date().toISOString(),
          method: method.toUpperCase(),
          url,
          status,
          durationMs: Math.max(0, Math.round(durationMs))
        }
      },
      targetOrigin
    );
  };

  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const startedAt = performance.now();
    const method =
      init?.method ?? (input instanceof Request ? input.method : "GET");
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;

    try {
      const response = await originalFetch(input, init);
      if (response.status >= 400) {
        postNetworkError(method, url, response.status, performance.now() - startedAt);
      }
      return response;
    } catch (error) {
      postNetworkError(method, url, 0, performance.now() - startedAt);
      throw error;
    }
  };

  const originalOpen = XMLHttpRequest.prototype.open;
  const originalSend = XMLHttpRequest.prototype.send;

  const xhrMeta = new WeakMap<XMLHttpRequest, { method: string; url: string; startedAt: number }>();

  XMLHttpRequest.prototype.open = function (
    method: string,
    url: string | URL,
    async?: boolean,
    username?: string | null,
    password?: string | null
  ): void {
    xhrMeta.set(this, {
      method,
      url: typeof url === "string" ? url : url.toString(),
      startedAt: 0
    });
    return originalOpen.call(this, method, url, async ?? true, username, password);
  };

  XMLHttpRequest.prototype.send = function (
    body?: Document | XMLHttpRequestBodyInit | null
  ): void {
    const meta = xhrMeta.get(this);
    if (meta) {
      meta.startedAt = performance.now();
      this.addEventListener("loadend", () => {
        if (this.status === 0 || this.status >= 400) {
          postNetworkError(
            meta.method,
            meta.url,
            this.status,
            performance.now() - meta.startedAt
          );
        }
      });
    }
    return originalSend.call(this, body);
  };
}
