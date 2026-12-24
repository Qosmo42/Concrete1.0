// The only browser surface the BOSS code uses. Two implementations:
//   ego.js     wraps an ego-browser Page (macOS; the user's real profile, recommended)
//   chrome.js  talks CDP to a Chrome the user started with --remote-debugging-port
// To support another browser, implement these methods and nothing else.
//
// interface Driver {
//   goto(url): Promise<void>                       navigate and wait for load
//   url(): Promise<string>
//   run(fn, arg): Promise<any>                     run fn(arg) in the page, JSON in/out
//   click(selector): Promise<boolean>              real mouse click on the element's centre;
//                                                  false when the element is absent
//   insertText(text): Promise<void>                type into the focused element
//   press(key): Promise<void>                      'Enter' etc.
//   wheel(dy): Promise<void>                       scroll the page with a real wheel event
//   pdf(html, file): Promise<void>                 print an HTML string to a PDF file
// }

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// Poll an in-page predicate. Both drivers share it so the BOSS code never sleeps blindly.
export async function waitFor(driver, fn, arg, { timeoutMs = 10000, everyMs = 300 } = {}) {
  const end = Date.now() + timeoutMs
  for (;;) {
    const v = await driver.run(fn, arg).catch(() => null)
    if (v) return v
    if (Date.now() > end) return null
    await sleep(everyMs)
  }
}

// Centre of the first element matching the selector, in CSS pixels, or null.
export function centreOf(selector) {
  const el = document.querySelector(selector)
  if (!el) return null
  el.scrollIntoView({ block: 'center' })
  const r = el.getBoundingClientRect()
  return r.width && r.height ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null
}
