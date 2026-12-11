/* ============================================================
   DeletePage — controller for delete/index.html (D-837(a)).
   ------------------------------------------------------------
   States: loading → signed-out → active | scheduled → done.
   The deletion flow itself is AccountDeletion's (shared with the
   Account page and the console's deletion banner). This file only
   draws the states and decides where each outcome lands.

   🔴 This page must stay self-contained: no link to any other
   console page, and on finishing it shows a final message here
   rather than sending the user to /console (which offers sign-up
   and, after sign-in, plan/subscription surfaces). See the comment
   at the top of delete/index.html.

   Sign-in: the console's own post-login return intent. We stash
   this page's path under App._NEXT_STORAGE_KEY's value; every
   sign-in arm comes back through the console root's boot, which
   replace()s to the stashed path before it renders anything
   (app.js _honorPostLoginNext). The key is duplicated here as a
   literal on purpose — this page must not load app.js — and the
   deploy gate checks the two stay equal.
   ============================================================ */

const DeletePage = {
    NEXT_STORAGE_KEY: 'dashie-post-login-next',

    _el() { return document.getElementById('content'); },

    _card(inner) {
        this._el().innerHTML = `
            <div class="dashie-login-overlay">
                <div class="dashie-login-card" id="login-card">
                    <img src="${BRAND.logo}" alt="${BRAND.productName}" class="dashie-login-logo">
                    ${inner}
                </div>
            </div>`;
    },

    _esc(s) {
        return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    },

    async init() {
        this._card('<div class="dashie-login-subtitle">Loading…</div>');
        DashieAuth.onAuthStateChange = (isAuth) => { isAuth ? this._showAccount() : this._showSignedOut(); };
        let ok = false;
        try { ok = await DashieAuth.init(); } catch (e) { console.error('[DeletePage] auth init failed:', e); }
        if (ok === true || DashieAuth.isAuthenticated) return this._showAccount();
        this._showSignedOut();
    },

    _showSignedOut() {
        // Inside the Home Assistant add-on, sign-in is the add-on's device flow, which this page does not draw.
        // Say so in text — no link, by the same rule as everything else here.
        if (DashieAuth.isAddonMode) {
            this._card(`
                <div class="dashie-login-title">Delete your ${BRAND.productName} account</div>
                <div class="dashie-login-subtitle">Sign in to the console on this Home Assistant first, then open this page again.</div>`);
            return;
        }
        // Same buttons as the console sign-in card (SignInButtons — D-843, John 12-11: "match our other sign-in pages").
        // No footer: the console's Privacy/Terms are anchor links to the website, which carries pricing — deliberately
        // omitted here (D-843, not overruled), and its version line is the CONSOLE's version, which this page is not.
        const apple = typeof ConsoleAppleSignIn !== 'undefined';
        const desc = `Use your ${BRAND.productName} account`;
        this._card(`
            <div class="dashie-login-title">Delete your ${BRAND.productName} account</div>
            <div class="dashie-login-subtitle">Sign in to the account you want to delete.</div>
            <div class="dashie-login-buttons">
                ${SignInButtons.google({ onClick: 'DeletePage.signIn()', desc })}
                ${apple ? SignInButtons.apple({ onClick: 'DeletePage.signInWithApple()', desc }) : ''}
            </div>`);
    },

    _stashReturn() {
        try { sessionStorage.setItem(this.NEXT_STORAGE_KEY, window.location.pathname); } catch (_) {}
    },

    signIn() {
        this._stashReturn();
        DashieAuth.signIn();
    },

    async signInWithApple() {
        const btn = document.getElementById('apple-signin-btn');
        if (btn) btn.disabled = true;
        this._stashReturn();
        try {
            await ConsoleAppleSignIn.start({
                edgeFunctionUrl: DashieAuth.edgeFunctionUrl,
                anonKey: DashieAuth.anonKey,
                navigate: (url) => { window.location.href = url; },
            });
        } catch (e) {
            if (btn) btn.disabled = false;
            Toast.error(e?.message || 'Apple sign-in could not start. Please try again.');
        }
    },

    async _showAccount() {
        // The return intent is spent once we are back here signed in.
        try { sessionStorage.removeItem(this.NEXT_STORAGE_KEY); } catch (_) {}
        this._card('<div class="dashie-login-subtitle">Loading your account…</div>');
        const state = await AccountDeletion.readState();
        if (!state) {
            this._card(`
                <div class="dashie-login-title">Couldn't load your account</div>
                <div class="dashie-login-subtitle">Check your connection and try again.</div>
                <div class="dashie-login-buttons">
                    <button class="dashie-path-btn primary" onclick="DeletePage._showAccount()">
                        <span class="dashie-path-text"><span class="dashie-path-label">Try again</span></span>
                    </button>
                </div>`);
            return;
        }
        if (!state.exists) return this._done('There is no account to delete for this sign-in.');
        state.deletionScheduledAt ? this._showScheduled(state.deletionScheduledAt) : this._showActive();
    },

    _signedInAs() {
        const email = DashieAuth.user?.email;
        return email ? `<div class="dashie-login-subtitle">Signed in as <strong>${this._esc(email)}</strong></div>` : '';
    },

    _footer() {
        return `
            <div class="dashie-login-buttons">
                <button class="dashie-path-btn ghost" onclick="DeletePage.signOut()">
                    <span class="dashie-path-text"><span class="dashie-path-label">Not you? Sign out</span></span>
                </button>
            </div>`;
    },

    _showActive() {
        this._card(`
            <div class="dashie-login-title">Delete your ${BRAND.productName} account</div>
            ${this._signedInAs()}
            <div class="dashie-login-subtitle" style="text-align:left;">
                <p><strong>Schedule deletion:</strong> your account is kept for a grace period, then permanently deleted —
                calendars, photos, chores, rewards, family members, OAuth tokens, voice profiles and devices. We'll show you
                the exact date and email it to you. Sign in here before then and choose “Keep account” to cancel.</p>
                <p><strong>Delete now:</strong> your account and all its data are permanently deleted right away.
                This cannot be undone.</p>
            </div>
            <div class="dashie-login-buttons">
                <button class="btn btn-danger" id="delete-account-btn" onclick="DeletePage.schedule()">Schedule deletion</button>
                <button class="btn btn-danger" id="delete-account-now-btn" onclick="DeletePage.deleteNow(false)">Delete now</button>
            </div>
            ${this._footer()}`);
    },

    _showScheduled(at) {
        this._card(`
            <div class="dashie-login-title">Your account is scheduled for deletion</div>
            ${this._signedInAs()}
            <div class="dashie-login-subtitle">It will be permanently deleted on <strong>${this._esc(AccountDeletion.formatDate(at))}</strong>.
                You can keep it, or delete it now.</div>
            <div class="dashie-login-buttons">
                <button class="btn btn-primary" id="keep-account-btn" onclick="DeletePage.keep()">Keep account</button>
                <button class="btn btn-danger" id="delete-account-now-btn" onclick="DeletePage.deleteNow(true)">Delete now</button>
            </div>
            ${this._footer()}`);
    },

    /** Final state. Ends HERE — no redirect into the console. */
    _done(message) {
        this._card(`
            <div class="dashie-login-title">${this._esc(message)}</div>
            <div class="dashie-login-subtitle">You can close this page.</div>`);
    },

    async schedule() {
        const result = await AccountDeletion.schedule({ button: document.getElementById('delete-account-btn') });
        if (!result) return;
        // D-843 F1 (John 12-11: "a cancel option that doesn't sign them out"): scheduling is REVERSIBLE, so stay signed
        // in and land on the scheduled card, where "Keep account" is one click — what the confirm copy promises.
        // ⚠️ This deliberately DIFFERS from the console Account page, which still signs out after scheduling
        // (account.js handleDeleteAccount). Parity is with John (via O); do not "fix" one to match the other unasked.
        // Delete-now still signs out: no account, no session.
        if (result.deletion_scheduled_at) return this._showScheduled(result.deletion_scheduled_at);
        const state = await AccountDeletion.readState();
        if (state?.deletionScheduledAt) return this._showScheduled(state.deletionScheduledAt);
        this._done('Your account is scheduled for deletion. To keep it, sign in here again before the date in your email.');
    },

    async deleteNow(pending) {
        const r = await AccountDeletion.deleteNow({ pending, button: document.getElementById('delete-account-now-btn') });
        if (!r) return;
        AccountDeletion.signOutLocal();
        if (r.outcome === 'deleted') return this._done(`Your ${BRAND.productName} account has been deleted.`);
        this._done(`We couldn't finish deleting right away. Your account is scheduled for deletion on ${AccountDeletion.formatDate(r.deletionScheduledAt)}.`);
    },

    async keep() {
        const btn = document.getElementById('keep-account-btn');
        if (btn) btn.disabled = true;
        if (!(await AccountDeletion.keep())) { if (btn) btn.disabled = false; return; }
        Toast.success('Your account has been restored.');
        // D-843 F2 (John 12-11 chose this over the console home page): end here. Keeping your account must not land
        // you back on the deletion menu — and must not hop into the console either (rule 3b; the surface Amazon flagged).
        this._done('Your account has been restored.');
    },

    async signOut() {
        AccountDeletion.signOutLocal();
        this._showSignedOut();
    },
};

window.DeletePage = DeletePage;
document.addEventListener('DOMContentLoaded', () => DeletePage.init());
