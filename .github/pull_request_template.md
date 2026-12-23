## Summary

<!-- Describe what this PR changes and why. -->

## Verification

- [ ] `npm run typecheck`
- [ ] `npm run lint`
- [ ] `npm test`
- [ ] `npm run build`

## Security Checklist

- [ ] No new broad host permissions (`<all_urls>`) added without justification
- [ ] Any captured URLs, headers, or text pass through `src/core/sanitizer.ts`
- [ ] No `innerHTML` or dynamic script evaluation introduced
