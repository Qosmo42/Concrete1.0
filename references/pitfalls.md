# What BOSS pages do that trips automation

Each line: what you see → why → what the code does. The list font, card layout and chat page structure were checked on the live site; the rest come from daily use.

- List salaries read like `-K·薪` → digits are drawn from a private-use font (U+E031..U+E03A = 0..9) → decoded in `site.decodeDigits`; detail pages show plain digits.
- `.boss-name` on a list card is the company, not the recruiter.
- The list has no pages → it grows on real wheel events → `scanList` scrolls until six turns add nothing.
- After about 120 chats in a day, 立即沟通 first shows 「还剩N次沟通机会」 and does nothing until 好 is clicked → the send loop clicks it.
- At the daily quota the page says 「您已达到沟通上限」 and the button stays → `daily-limit`, stop for today.
- 立即沟通 sometimes jumps straight to the chat page, sometimes stays and only changes the button to 继续沟通 → both count as opened.
- Some conversations show only the recruiter's name in the list → the code opens the newest few and checks the conversation header.
- Headhunter postings open their chat under the agency's name → skipped by default; when allowed, the code trusts the conversation BOSS selects after the jump.
- Calling `element.click()` from page script does not send → only trusted (real mouse) clicks do; both drivers click through the browser's input layer.
- Reading `body.innerText` to verify a send picks up other chats' previews → verification reads only our own messages in the open thread (`.chat-record li.item-myself`).
- A retry after a half-finished send finds the button already at 继续沟通 → the code opens the chat and looks for its own sentence before typing again.
- Killing the CLI does not stop a script running inside ego → `B stop` writes a STOP file the loop checks before every job.
- A detail page that never renders must not count as a rejection → it is recorded as `failed` and retried; three in a row stops the run.
- Same company, different display names (`万联易达` / `北京万联易达互联科技`) → names of three or more characters match as substrings; shorter ones only exactly.
- BOSS's own auto greeting, when on, sends a message before ours → the user switches it off in BOSS settings.
- Chrome 136+ refuses remote debugging on the default profile → the Chrome driver needs its own `--user-data-dir`.
