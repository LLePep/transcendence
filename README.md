# transcendence

## Supported Browsers

The frontend build targets (`frontend/.browserslistrc` and `frontend/vite.config.ts`) and UI adaptations explicitly support:

| Browser | Minimum Version | Rendering / JS Engine | Notes |
|---|---|---|---|
| **Google Chrome** | 111+ | Blink / V8 | Desktop & Android |
| **Mozilla Firefox** | 128+ | Gecko / SpiderMonkey | Standard CSS scrollbars (`scrollbar-width`, `scrollbar-color`), `@property` support |
| **Opera** | 97+ | Blink / V8 | Covered via `Opera >= 97` |
| **Opera GX** | Chromium 111+ | Blink / V8 | Shares the Opera / Chromium engine (covered by `Opera >= 97`) |
| **Apple Safari** | 16.4+ | WebKit / JavaScriptCore | macOS & iOS (`100dvh`, PNG/Apple Touch favicons, `autoComplete` / OTP autofill) |

### Cross-Browser Implementation Details

- **Build & CSS targets:** Configured in `frontend/.browserslistrc` and mirrored in `frontend/vite.config.ts` (`build.target` and `build.cssTarget`).
- **Layout & Scrolling:** `100dvh` with `100vh` fallback for mobile address-bar handling, `overflow-x: clip` (preserving `position: sticky` on the navbar), and standard `scrollbar-width` / `scrollbar-color` alongside `::-webkit-scrollbar`.
- **Icons & Metadata:** Multi-format favicons (`favicon.svg`, `favicon-32x32.png`, `apple-touch-icon.png`) and `<meta name="theme-color">`.
- **Forms, Events & Media:** Explicit `htmlFor` + `id` and `autoComplete` attributes (`username`, `email`, `current-password`, `new-password`, `one-time-code`), `pointerdown` for outside-click menus (mouse + touch), locale-aware date/number formatting (`i18n.language`), `prefers-reduced-motion` support, and avatar image `onError` fallback when third-party images are blocked by strict tracking protection.
- **Reverse Proxy:** `rev-proxy/nginx.conf` sets `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: SAMEORIGIN`, and WebSocket upgrade headers for `/socket.io/`.

### Local HTTPS Testing Note

In development, Nginx serves HTTPS on `https://localhost:1026` with a self-signed certificate (`rev-proxy/Dockerfile`). When testing on Chrome, Firefox, Opera, Opera GX, or Safari, accept the self-signed certificate exception on `https://localhost:1026` before testing WebSockets (`wss://`) or Google OAuth callbacks.
