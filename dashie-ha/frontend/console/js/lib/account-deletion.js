/* ============================================================
   AccountDeletion — the ONE client flow for deleting an account.
   ------------------------------------------------------------
   Shared by three hosts, so the confirm copy, the typed-email
   guard and the op choice exist once:
     - AccountPage (Danger Zone: Schedule deletion / Delete now)
     - App's global "scheduled for deletion" banner (Keep / Delete now)
     - delete/ — the standalone deletion-only page (D-837(a))
   Extracted from account.js + app.js on 2026-12-11 (U). Behaviour
   is unchanged; only where it lives moved.

   It owns: confirms, the server ops, the Apple note, local sign-out.
   It does NOT own: where the host goes afterwards (callbacks) or
   button state (an optional `button` element is passed in).

   Server ops (database-operations):
     delete_account                    schedule (grace window; server's)
     delete_account { immediate:true } delete now from an ACTIVE account —
                                       runs the schedule step first, which is
                                       where Sign in with Apple is revoked (D11)
     delete_account_now                delete now from an already-SCHEDULED
                                       account (Apple revoked when scheduled)
     cancel_account_deletion           "Keep account"
   Both delete-now ops are deliberate; pick by state, never swap them.

   🔴 NO GRACE-PERIOD NUMBER HERE (O's ruling, D11, 2026-10-23): the only
   date a user sees is the server's returned `deletion_scheduled_at`.
   ============================================================ */

const AccountDeletion = {
    /** Long date for a server ISO timestamp, or null. */
    formatDate(iso) {
        if (!iso) return null;
        return new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    },

    /** Clear this browser's session. Callers then navigate wherever their page belongs. */
    signOutLocal() {
        try { localStorage.clear(); } catch (_) {}
        try { sessionStorage.clear(); } catch (_) {}
        try { DashieAuth.signOut?.(); } catch (_) {}
    },

    /** { exists, deletionScheduledAt } from check-subscription, or null on a network failure. */
    async readState() {
        let resp;
        try {
            resp = await DashieAuth.edgeFunctionRequest('check-subscription', { auth_user_id: DashieAuth.jwtUserId });
        } catch (_) { return null; }
        return { exists: !!resp && resp.subscription_status != null, deletionScheduledAt: resp?.deletion_scheduled_at || null };
    },

    _email() {
        const email = DashieAuth.user?.email || '';
        if (!email) Toast.error('Not signed in — please reload and try again.');
        return email;
    },

    _busy(button, label) {
        if (!button) return () => {};
        const original = button.textContent;
        button.disabled = true; button.textContent = label;
        return () => { button.disabled = false; button.textContent = original; };
    },

    /**
     * Schedule deletion. Resolves to the server reply on success, null if the user
     * cancelled or it failed (an error toast is already shown).
     */
    async schedule({ button } = {}) {
        const email = this._email();
        if (!email) return null;
        const confirmed = await ConfirmModal.confirm({
            title: 'Schedule account deletion?',
            message: [
                'Your account is kept for a grace period, then permanently deleted. We\'ll show you',
                'the exact date and email it to you.',
                '',
                'Until then your data stays intact. Sign in and choose “Keep account” to cancel.',
                '',
                'When the date arrives this removes everything — calendars, photos, chores,',
                'rewards, family members, OAuth tokens, voice profiles, and devices.',
            ].join('\n'),
            confirmLabel: 'Schedule deletion',
            cancelLabel: 'Keep My Account',
            danger: true,
            requireTypedConfirmation: email,
            typedConfirmationLabel: `Type ${email} to confirm`,
        });
        if (!confirmed) return null;
        const restore = this._busy(button, 'Scheduling…');
        try {
            const result = await DashieAuth.dbRequest('delete_account', {});
            if (result?.scheduled !== true) throw new Error(result?.error || 'Could not schedule deletion');
            await this.appleNote(result);
            return result;
        } catch (err) {
            console.error('[AccountDeletion] schedule failed:', err);
            restore();
            Toast.error(`Couldn't schedule deletion: ${String(err?.message || err)}`);
            return null;
        }
    },

    /**
     * Delete NOW. `pending` = the account is already scheduled (the banner's case).
     * Resolves to one of:
     *   { outcome: 'deleted' }
     *   { outcome: 'scheduled', deletionScheduledAt }  — active path only: the server
     *        scheduled but could not finish the hard delete, and says so
     *   null — cancelled or failed (an error toast is already shown)
     */
    async deleteNow({ pending = false, button } = {}) {
        const email = this._email();
        if (!email) return null;
        const ok = await ConfirmModal.confirm(pending ? {
            title: 'Delete account now?',
            message: 'This permanently deletes your account and ALL data right now — calendars, photos, family, devices, everything. This cannot be undone.',
            confirmLabel: 'Delete now',
            cancelLabel: 'Cancel',
            danger: true,
            requireTypedConfirmation: email,
            typedConfirmationLabel: `Type ${email} to confirm`,
        } : {
            title: 'Delete account now?',
            message: [
                'This permanently deletes your account and ALL its data right now — calendars, photos, chores,',
                'rewards, family members, OAuth tokens, voice profiles, and devices.',
                '',
                'This cannot be undone.',
            ].join('\n'),
            confirmLabel: 'Delete now',
            cancelLabel: 'Keep My Account',
            danger: true,
            requireTypedConfirmation: email,
            typedConfirmationLabel: `Type ${email} to confirm`,
        });
        if (!ok) return null;
        const restore = this._busy(button, 'Deleting…');
        try {
            if (pending) {
                const r = await DashieAuth.dbRequest('delete_account_now', {});
                if (r?.deleted !== true) throw new Error(r?.error || 'Deletion did not complete');
                return { outcome: 'deleted' };
            }
            const r = await DashieAuth.dbRequest('delete_account', { immediate: true });
            if (r?.deleted === true) { await this.appleNote(r); return { outcome: 'deleted' }; }
            if (r?.scheduled === true && r?.deletion_scheduled_at) {
                await this.appleNote(r);
                return { outcome: 'scheduled', deletionScheduledAt: r.deletion_scheduled_at };
            }
            throw new Error(r?.error || 'Deletion did not complete');
        } catch (err) {
            console.error('[AccountDeletion] deleteNow failed:', err);
            restore();
            Toast.error(pending ? 'Delete failed: ' + (err?.message || err) : `Couldn't delete your account: ${String(err?.message || err)}`);
            return null;
        }
    },

    /** "Keep account". Resolves true when the pending deletion was cancelled. */
    async keep() {
        try {
            await DashieAuth.dbRequest('cancel_account_deletion', {});
            return true;
        } catch (e) {
            Toast.error('Could not restore account: ' + (e?.message || e));
            return false;
        }
    },

    /** An Apple account deleted from the web is NOT revoked at Apple (appleDeletionGate, account-apple-revoke.ts): the
     *  deletion proceeds and the user must be told the one manual step, or they reasonably think they are done. */
    async appleNote(reply) {
        const note = typeof ConsoleAppleSignIn !== 'undefined' ? ConsoleAppleSignIn.notRevokedNote(reply) : '';
        if (!note) return;
        await ConfirmModal.confirm({ title: 'One more step for your Apple ID', message: note, confirmLabel: 'OK', hideCancel: true });
    },
};

window.AccountDeletion = AccountDeletion;
