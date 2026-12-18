/* ============================================================
   Chores & Rewards Options Modal (shared)
   ============================================================ */

const OptionsModal = {
    _open: false,
    _form: null,
    _opened: null,       // the form as it opened: _save writes only what differs from it (D-826)
    _saving: false,
    _userSettings: null,
    _allFamilyMembers: null,
    _onSaved: null,      // callback(fullSettings) after successful save

    open(userSettings, allFamilyMembers, onSaved) {
        this._userSettings = userSettings || {};
        this._allFamilyMembers = allFamilyMembers || [];
        this._onSaved = onSaved || null;
        const s = this._userSettings;
        this._form = {
            choresEnabled: s.chores?.enabled !== false,
            rewardsEnabled: s.rewards?.enabled !== false,
            anyoneEnabled: s.chores?.anyoneEnabled !== false,
            participants: Array.isArray(s.chores?.participants) ? [...s.chores.participants] : null,
            upcomingDays: Number.isFinite(s.chores?.upcomingDays) ? s.chores.upcomingDays : 7,
        };
        this._opened = JSON.parse(JSON.stringify(this._form));
        this._open = true;
        App.renderPage();
    },

    close() {
        this._open = false;
        this._form = null;
        this._opened = null;
        this._onSaved = null;
        App.renderPage();
    },

    /** Anything to lose? D-826's own diff, NOT a JSON compare: the same people selected in another order, or a toggle
     *  flipped and flipped back, is no change and must not prompt (D-866). ⚠️ null ("everyone, incl. members added
     *  later") vs every current member listed IS a change here, deliberately — _sameParticipants says so, and it is
     *  one: the stored meaning differs for the next member added. */
    _isDirty() {
        return !!(this._form && this._opened) && Object.keys(this._changes(this._form, this._opened)).length > 0;
    },

    /** The ✕ and the backdrop (D-866, John 2026-12-17). Unchanged ⇒ close as before. Changed ⇒ ask: Keep editing /
     *  Discard / Save changes. CANCEL does NOT come here — it is the explicit discard, and asking "discard?" after
     *  "Cancel" is noise (John's ruling (a)). */
    async _requestClose() {
        if (this._saving) return;
        if (!this._isDirty()) return this.close();
        if (typeof ConfirmModal.choose !== 'function') {
            // Cache skew: a NEW options-modal.js paired with an OLD cached confirm-modal.js (they load under separate
            // ?v= stamps). Degrade to the pre-D-866 close rather than leave a dead ✕ — and say so.
            console.warn('DROP: UNSAVED_PROMPT ConfirmModal.choose missing (stale confirm-modal.js cached) — closing without the prompt; unsaved edits discarded');
            return this.close();
        }
        const form = this._form;
        const choice = await ConfirmModal.choose();
        if (this._form !== form) return;           // closed or reopened while the prompt was up
        if (choice === 'save') return this._save();
        if (choice === 'discard') return this.close();
        // 'keep' — leave the modal exactly as it is
    },

    /** Same participants? null means "everyone, including members added later", so it equals only null. */
    _sameParticipants(a, b) {
        if (a === null || b === null) return a === b;
        return a.length === b.length && a.every(id => b.includes(id));
    },

    /** The nested partial of ONLY what the user changed since open() (D-826). The page renders page-load settings
     *  (chores.js / rewards.js have no live refresh), so re-sending an untouched field writes a stale value over a
     *  change made elsewhere since, e.g. rewards turned on from the dashboard. Empty object = nothing changed. */
    _changes(f, o) {
        const chores = {};
        if (f.choresEnabled !== o.choresEnabled) chores.enabled = f.choresEnabled;
        if (f.anyoneEnabled !== o.anyoneEnabled) chores.anyoneEnabled = f.anyoneEnabled;
        if (!this._sameParticipants(f.participants, o.participants)) chores.participants = f.participants;
        if (f.upcomingDays !== o.upcomingDays) chores.upcomingDays = f.upcomingDays;
        const patch = {};
        if (Object.keys(chores).length) patch.chores = chores;
        if (f.rewardsEnabled !== o.rewardsEnabled) patch.rewards = { enabled: f.rewardsEnabled };
        return patch;
    },

    render() {
        if (!this._open || !this._form) return '';
        const f = this._form;
        const members = this._allFamilyMembers || [];
        const participantsList = f.participants === null ? members.map(m => m.id) : f.participants;

        const memberCircles = members.map(m => {
            const isSel = participantsList.includes(m.id);
            const name = m.nickname || (m.full_name || '').split(' ')[0] || 'Unknown';
            const initial = (m.full_name || m.nickname || '?')[0].toUpperCase();
            const color = m.assigned_color || '#999';
            return `
                <button type="button" class="member-circle ${isSel ? 'selected' : ''}"
                    onclick="OptionsModal._toggleParticipant('${m.id}')" title="${this._escape(name)}">
                    <div class="member-avatar" style="background: ${color};">
                        ${this._escape(initial)}
                        ${isSel ? '<span class="check-badge">✓</span>' : ''}
                    </div>
                    <div class="member-label">${this._escape(name)}</div>
                </button>
            `;
        }).join('');

        return `
            <div class="modal-backdrop" onclick="OptionsModal._onBackdrop(event)">
                <div class="modal" onclick="event.stopPropagation()">
                    <div class="modal-header">
                        <span class="modal-title">Chores &amp; Rewards Options</span>
                        <button class="modal-close" onclick="OptionsModal._requestClose()">✕</button>
                    </div>
                    <div class="modal-body">
                        <div class="chore-field">
                            <label class="toggle-row">
                                <span class="toggle-text">Enable Chores</span>
                                <label class="toggle"><input type="checkbox" ${f.choresEnabled ? 'checked' : ''}
                                    onchange="OptionsModal._form.choresEnabled = this.checked; App.renderPage();">
                                    <span class="toggle-slider"></span></label>
                            </label>
                            <div class="field-hint">Master switch for chores. Disabling hides chores on all devices.</div>
                        </div>

                        <div class="chore-field">
                            <label class="toggle-row">
                                <span class="toggle-text">Enable Rewards</span>
                                <label class="toggle"><input type="checkbox" ${f.rewardsEnabled ? 'checked' : ''}
                                    onchange="OptionsModal._form.rewardsEnabled = this.checked; App.renderPage();">
                                    <span class="toggle-slider"></span></label>
                            </label>
                            <div class="field-hint">Family members can redeem points for rewards when enabled.</div>
                        </div>

                        <div class="chore-field">
                            <label class="toggle-row">
                                <span class="toggle-text">Allow "Anyone" Chores</span>
                                <label class="toggle"><input type="checkbox" ${f.anyoneEnabled ? 'checked' : ''}
                                    onchange="OptionsModal._form.anyoneEnabled = this.checked; App.renderPage();">
                                    <span class="toggle-slider"></span></label>
                            </label>
                            <div class="field-hint">When on, chores can be marked "Anyone" so any participant can complete them.</div>
                        </div>

                        <div class="chore-field">
                            <label class="chore-field-label">Upcoming Days</label>
                            <input type="number" class="chore-field-input" value="${f.upcomingDays}"
                                min="1" max="30" style="max-width: 120px;"
                                oninput="OptionsModal._form.upcomingDays = parseInt(this.value) || 7">
                            <div class="field-hint">How many days ahead to show upcoming chores.</div>
                        </div>

                        <div class="chore-field">
                            <div class="chore-field-header">
                                <label class="chore-field-label">Chore Participants</label>
                                <div class="quick-selectors">
                                    <button type="button" class="quick-btn" onclick="OptionsModal._selectAll()">All</button>
                                    <button type="button" class="quick-btn" onclick="OptionsModal._selectKids()">Kids Only</button>
                                    <button type="button" class="clear-link" onclick="OptionsModal._clear()">Clear</button>
                                </div>
                            </div>
                            <div class="field-hint" style="margin-bottom: 8px;">Only selected members appear in the Assignments view.</div>
                            <div class="member-row">${memberCircles}</div>
                        </div>
                    </div>
                    <div class="modal-footer">
                        <button class="btn btn-ghost" onclick="OptionsModal.close()" ${this._saving ? 'disabled' : ''}>Cancel</button>
                        <button class="btn btn-primary" onclick="OptionsModal._save()" ${this._saving ? 'disabled' : ''}>
                            ${this._saving ? 'Saving…' : 'Save'}
                        </button>
                    </div>
                </div>
            </div>
        `;
    },

    _onBackdrop(event) { if (event.target === event.currentTarget) this._requestClose(); },

    _toggleParticipant(id) {
        if (this._form.participants === null) {
            this._form.participants = (this._allFamilyMembers || []).map(m => m.id);
        }
        const idx = this._form.participants.indexOf(id);
        if (idx >= 0) this._form.participants.splice(idx, 1);
        else this._form.participants.push(id);
        App.renderPage();
    },

    _selectAll() {
        this._form.participants = (this._allFamilyMembers || []).map(m => m.id);
        App.renderPage();
    },

    _selectKids() {
        this._form.participants = (this._allFamilyMembers || [])
            .filter(m => m.relationship === 'child').map(m => m.id);
        App.renderPage();
    },

    _clear() {
        this._form.participants = [];
        App.renderPage();
    },

    async _save() {
        const f = this._form;
        if (!f) return;

        this._saving = true;
        App.renderPage();

        try {
            // Patch only the fields the user CHANGED (D-826). Owning a key is not enough: this modal opens on
            // page-load values, so sending an untouched one reverted a change another client made since.
            // The server deep-merges the partial over the stored blob.
            const patch = this._changes(f, this._opened || {});
            if (Object.keys(patch).length) await DashieAuth.patchUserSettings(patch);

            // Local view of the result for the onSaved callback (pages use
            // it to update their own _userSettings render state).
            const full = {
                ...(this._userSettings || {}),
                chores: { ...(this._userSettings?.chores || {}), ...patch.chores },
                rewards: { ...(this._userSettings?.rewards || {}), ...patch.rewards },
            };

            const cb = this._onSaved;
            this._open = false;
            this._form = null;
            this._opened = null;
            this._onSaved = null;

            if (cb) cb(full);
        } catch (e) {
            console.error('[OptionsModal] Save failed:', e);
            Toast.error(Toast.friendly(e, 'save options'));
        } finally {
            this._saving = false;
            App.renderPage();
        }
    },

    _escape(s) {
        if (s === null || s === undefined) return '';
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    },
};
