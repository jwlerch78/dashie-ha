/* ============================================================
   CalendarListWrites — change ONE calendar id in a stored list (D-827)

   The active list, the hidden list and a member's assigned calendars
   used to be saved WHOLE, from this page's copy. A dashboard (or a
   second console tab) holding a different copy then undid this page's
   toggles, and this page undid theirs: last writer wins.

   These ops send only the one change; the server applies it to the
   CURRENT stored list in a single UPDATE, so nobody's toggle is lost.

   Older server: an edge function without the toggle ops answers
   400 "Invalid operation". Then we fall back to the old whole-list
   write (with this page's copy, i.e. the previous behaviour) and say
   so with a greppable FALLBACK: line. Never silently.
   ============================================================ */

const CalendarListWrites = {
    _isUnknownOp(e) {
        const m = String((e && e.message) || e || '');
        return /\b400\b/.test(m) && /Invalid operation/i.test(m);
    },

    /** kind: 'active' | 'hidden'. wholeList: () => string[], only called on the fallback. */
    async toggle(kind, calendarId, on, wholeList) {
        const op = kind === 'hidden' ? 'toggle_hidden_calendar' : 'toggle_active_calendar';
        try {
            return await DashieAuth.dbRequest(op, { calendar_id: calendarId, on: on === true });
        } catch (e) {
            if (!this._isUnknownOp(e)) throw e;
            console.warn(`[CalendarListWrites] FALLBACK: ${op} unknown to this server, saving the whole ${kind} list`);
            const save = kind === 'hidden' ? 'save_hidden_calendars' : 'save_calendar_config';
            const key = kind === 'hidden' ? 'hidden_calendar_ids' : 'active_calendar_ids';
            return DashieAuth.dbRequest(save, { [key]: wholeList() });
        }
    },

    /** Returns the member's assigned_calendars as stored after the change. wholeList: () => string[]. */
    async toggleMember(memberId, calendarId, on, wholeList) {
        try {
            const r = await DashieAuth.dbRequest('toggle_member_calendar', { member_id: memberId, calendar_id: calendarId, on: on === true });
            return r && Array.isArray(r.assigned_calendars) ? r.assigned_calendars : null;
        } catch (e) {
            if (!this._isUnknownOp(e)) throw e;
            console.warn('[CalendarListWrites] FALLBACK: toggle_member_calendar unknown to this server, saving the whole list');
            const r = await DashieAuth.dbRequest('update_family_member', { member_id: memberId, updates: { assigned_calendars: wholeList() } });
            const m = r && (r.member || r.data);
            return m && Array.isArray(m.assigned_calendars) ? m.assigned_calendars : null;
        }
    },
};

if (typeof window !== 'undefined') window.CalendarListWrites = CalendarListWrites;
