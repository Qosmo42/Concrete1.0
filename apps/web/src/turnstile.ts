type Turnstile = {
  render(
    target: HTMLElement,
    options: {
      sitekey: string;
      action: string;
      callback: (token: string) => void;
      "error-callback": () => void;
      "expired-callback": () => void;
      "timeout-callback": () => void;
    },
  ): string;
  remove(id: string): void;
};

function load(): Promise<Turnstile> {
  const browser = window as Window & { turnstile?: Turnstile };
  if (browser.turnstile) return Promise.resolve(browser.turnstile);
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src =
      "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    const timer = setTimeout(() => {
      script.remove();
      reject(new Error("Verification unavailable"));
    }, 15000);
    script.onload = () => {
      clearTimeout(timer);
      if (browser.turnstile) resolve(browser.turnstile);
      else reject(new Error("Verification unavailable"));
    };
    script.onerror = () => {
      clearTimeout(timer);
      script.remove();
      reject(new Error("Verification unavailable"));
    };
    document.head.append(script);
  });
}

// A fresh widget per write: Siteverify tokens cannot be reused or replayed.
export async function challenge(target: HTMLElement, sitekey: string) {
  const widget = await load();
  let id: string | undefined;
  try {
    return await new Promise<string>((resolve, reject) => {
      const fail = () => reject(new Error("Verification failed"));
      id = widget.render(target, {
        sitekey,
        action: "generate",
        callback: resolve,
        "error-callback": fail,
        "expired-callback": fail,
        "timeout-callback": fail,
      });
      target.scrollIntoView({ block: "nearest" });
    });
  } finally {
    if (id !== undefined) widget.remove(id);
  }
}
