# Show user-supplied links and HTML safely

Anything a user types can be shown to other users, so treat it as hostile. React already escapes
text, so `{comment.body}` can't inject HTML. The risks come from **links**, **HTML** and **redirects**.

## Text

Render it as text. That's it.

```tsx
<Typography.Paragraph className="whitespace-pre-wrap">{comment.body}</Typography.Paragraph>
```

## Links

A `href` of `javascript:alert(1)` runs code when clicked. Never put a user-supplied URL straight
into `href` or `src`. Use `SafeLink`, which drops anything that isn't `http(s)` (or relative), and
adds `rel="noopener noreferrer nofollow"` to external links:

```tsx
import { SafeLink } from '@/components/SafeLink'

;<SafeLink href={profile.website}>Website</SafeLink>
```

For other attributes, use `safeUrl()` from `@/lib/safe-url`, which returns `undefined` for anything
unsafe:

```tsx
const src = safeUrl(post.coverImage, { allowRelative: false })
{
  src && <img src={src} alt="" />
}
```

## Redirects after sign-in

`?from=` style parameters can send people to a phishing site after they sign in. Use
`safeRedirectPath()`, which only allows paths inside the app (`/profile`), never `//evil.com` or
`https://evil.com`:

```ts
navigate(safeRedirectPath(searchParams.get('from'), '/'))
```

## Rich text / HTML

The template has no rich text. If you add an editor (Markdown, TipTap, Plate, …):

1. **Store** the editor's structured format (JSON) or Markdown, not HTML, where possible.
2. **Render** with the editor's own React renderer, or Markdown with a renderer that does not
   allow raw HTML (`react-markdown` without `rehype-raw`).
3. Pass every link and image URL in the content through `safeUrl()`.
4. If you truly must render HTML, sanitize it with [DOMPurify](https://github.com/cure53/DOMPurify)
   immediately before rendering, and add a reviewed `eslint-disable-next-line` with a comment
   explaining why. ESLint blocks `dangerouslySetInnerHTML` everywhere else.

## Error messages

Show `friendlyError(error)` (or `<ErrorAlert error={error} />`), not `error.message`. Database
errors can reveal table and column names.

## File uploads

Restrict type and size in the **bucket settings** (enforced by the server) and in the policies,
not only in the file picker. Serve private files through short-lived signed URLs. Never let an
uploaded file's name decide where it's stored: generate the path, as `ProfilePage.tsx` does.
