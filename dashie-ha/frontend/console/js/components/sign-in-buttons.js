/* ============================================================
   SignInButtons — the "Sign in with Google" / "Sign in with Apple"
   buttons, drawn ONCE for every page that shows them.
   ------------------------------------------------------------
   Hosts:
     - App._showLogin (js/app.js)     — the console sign-in card
     - DeletePage (js/delete-page.js) — the deletion-only page (D-837(a))
   The delete page cannot load app.js (its whole point: the console's
   plan/subscription/credits code is ABSENT there, not hidden), so the
   markup lives here instead of being pasted twice (seam rule; D-843,
   John 2026-12-11: the page should match our other sign-in pages).

   Pure markup: returns HTML strings, holds no state, loads nothing.
   Callers pass an `onClick` attribute value they control (never user
   input) and a sub-label. Styling is console/css/components.css
   (.dashie-path-*), which the HA edition ships too.
   ============================================================ */

const SignInButtons = {
    /** The primary (orange-outlined) Google button. */
    google({ onClick, desc }) {
        return `
                        <button class="dashie-path-btn primary" onclick="${onClick}">
                            <span class="dashie-path-icon">
                                <svg width="36" height="36" viewBox="0 0 48 48">
                                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
                                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
                                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
                                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
                                </svg>
                            </span>
                            <span class="dashie-path-text">
                                <span class="dashie-path-label">Sign in with Google</span>
                                <span class="dashie-path-desc">${desc}</span>
                            </span>
                        </button>`;
    },

    /** The secondary Apple button. `id` is what ConsoleAppleSignIn disables while it redirects. */
    apple({ onClick, desc }) {
        return `
                        <button class="dashie-path-btn secondary" id="apple-signin-btn" onclick="${onClick}">
                            <span class="dashie-path-icon">
                                <svg width="30" height="30" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                    <path d="M16.37 12.6c-.02-2.2 1.8-3.26 1.88-3.31-1.03-1.5-2.62-1.7-3.18-1.73-1.35-.14-2.64.8-3.33.8-.69 0-1.74-.78-2.86-.76-1.47.02-2.83.86-3.59 2.17-1.53 2.66-.39 6.59 1.1 8.75.73 1.05 1.6 2.23 2.73 2.19 1.1-.04 1.51-.71 2.84-.71 1.32 0 1.7.71 2.86.69 1.18-.02 1.93-1.07 2.65-2.13.84-1.22 1.18-2.4 1.2-2.46-.03-.01-2.3-.88-2.3-3.5zM14.2 6.13c.6-.73 1.01-1.75.9-2.76-.87.03-1.92.58-2.54 1.31-.56.65-1.05 1.68-.92 2.67.97.08 1.96-.49 2.56-1.22z"/>
                                </svg>
                            </span>
                            <span class="dashie-path-text">
                                <span class="dashie-path-label">Sign in with Apple</span>
                                <span class="dashie-path-desc">${desc}</span>
                            </span>
                        </button>`;
    },
};

window.SignInButtons = SignInButtons;
