# Third-Party Notices

Open Sky is licensed under the Apache License, Version 2.0 (`LICENSE`). It depends on open-source packages installed via npm. Below are the direct runtime dependencies and notable copyleft/weak-copyleft notices.

## Weak-Copyleft Notice (MPL-2.0)

### `@novnc/novnc`
- **License:** Mozilla Public License 2.0 (`MPL-2.0`)
- **Upstream Source:** https://github.com/novnc/noVNC
- **Usage:** Embedded unmodified from npm (`@novnc/novnc`) as the VNC canvas client for Orgo cloud desktop displays.
- **Source Availability:** Under MPL-2.0 Section 3.2, if you distribute compiled/packaged binaries containing `@novnc/novnc`, you must inform recipients how to obtain the source code of `@novnc/novnc` (available at the upstream repository above). Open Sky v0.1.0 is distributed source-only.

## Direct Runtime Dependencies

| Package | License | Repository |
| --- | --- | --- |
| `@novnc/novnc` | MPL-2.0 | https://github.com/novnc/noVNC |
| `dotenv` | BSD-2-Clause | https://github.com/motdotla/dotenv |
| `express` | MIT | https://github.com/expressjs/express |
| `lucide-react` | ISC | https://github.com/lucide-icons/lucide |
| `react` | MIT | https://github.com/facebook/react |
| `react-dom` | MIT | https://github.com/facebook/react |

## Direct Development & Build Dependencies

| Package | License | Repository |
| --- | --- | --- |
| `electron` | MIT | https://github.com/electron/electron |
| `vite` | MIT | https://github.com/vitejs/vite |
| `@vitejs/plugin-react` | MIT | https://github.com/vitejs/vite-plugin-react |
| `tailwindcss` / `@tailwindcss/vite` | MIT | https://github.com/tailwindlabs/tailwindcss |
| `esbuild` | MIT | https://github.com/evanw/esbuild |
| `typescript` | Apache-2.0 | https://github.com/microsoft/TypeScript |
| `vitest` | MIT | https://github.com/vitest-dev/vitest |
| `concurrently` | MIT | https://github.com/open-cli-tools/concurrently |
| `wait-on` | MIT | https://github.com/jeffbski/wait-on |

Full license metadata for every transitive package is tracked in `package-lock.json`.
