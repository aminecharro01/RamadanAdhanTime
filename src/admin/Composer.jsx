import { useState } from 'react';
import { runAction, thisDevice } from './api';
import { Field, Notice, Panel } from './ui';
import { formatDate, inputClass, plainButton, primaryButton } from './shared';

const EMPTY = { titleEn: '', bodyEn: '', titleAr: '', bodyAr: '', url: '', language: 'all', place: 'all', when: '' };
const TEMPLATES = {
    'New version': {
        titleEn: 'New version available', bodyEn: 'Open AdhanTime and tap Update to get the latest improvements.',
        titleAr: 'يتوفر إصدار جديد', bodyAr: 'افتح تطبيق وقت الأذان واضغط «تحديث» للحصول على آخر التحسينات.',
    },
    'Friday reminder': {
        titleEn: "Jumu'ah Mubarak", bodyEn: 'Remember to read Surah Al-Kahf today.',
        titleAr: 'جمعة مباركة', bodyAr: 'لا تنسَ قراءة سورة الكهف اليوم.',
    },
};

const plural = (n) => `${n} ${n === 1 ? 'device' : 'devices'}`;

/** Writes a notification, then tests, schedules or sends it. */
const Composer = ({ data, onDone }) => {
    const [form, setForm] = useState(EMPTY);
    const [confirming, setConfirming] = useState(false);
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState(null);

    const change = (patch) => { setForm(f => ({ ...f, ...patch })); setConfirming(false); setNotice(null); };
    const bind = (name) => ({ value: form[name], onChange: (e) => change({ [name]: e.target.value }) });

    const run = async (task) => {
        setBusy(true);
        setNotice(null);
        try { setNotice({ ok: true, text: await task() }); } catch (e) { setNotice({ ok: false, text: e.message }); }
        setBusy(false);
        setConfirming(false);
    };

    const test = () => run(async () => {
        const endpoint = await thisDevice();
        if (!endpoint) throw new Error('This browser is not subscribed. Open the app here and enable notifications first.');
        await runAction('test', { ...form, endpoint });
        return 'Test sent to this device.';
    });

    const send = () => run(async () => {
        const sendAt = form.when ? new Date(form.when).getTime() : null;
        const { result, scheduled } = await runAction('send', { ...form, sendAt });
        setForm(EMPTY);
        onDone();
        if (scheduled) return `Scheduled for ${formatDate(scheduled)}.`;
        return `Sent to ${plural(result.sent)}${result.failed ? `, ${result.failed} failed` : ''}.`;
    });

    const audience = form.place === 'all' ? null : data.places.find(p => p.key === form.place);
    const languageName = { all: '', en: ' using English', ar: ' using Arabic' }[form.language];
    const target = `${audience ? `subscribers in ${audience.name}` : 'all subscribers'}${languageName}`;

    return (
        <Panel title="Send a notification">
            <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
                <span className="text-slate-400">Start from:</span>
                {Object.entries(TEMPLATES).map(([name, template]) => (
                    <button key={name} type="button" onClick={() => change(template)} className="rounded-lg border border-slate-700 px-3 py-1 text-slate-200 hover:bg-slate-800">{name}</button>
                ))}
            </div>

            <form onSubmit={(e) => { e.preventDefault(); if (confirming) send(); else setConfirming(true); }} className="space-y-4">
                <div className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-3">
                        <Field label="Title in English"><input maxLength={80} className={inputClass} {...bind('titleEn')} /></Field>
                        <Field label="Message in English"><textarea rows={3} maxLength={240} className={inputClass} {...bind('bodyEn')} /></Field>
                    </div>
                    <div className="space-y-3">
                        <Field label="Title in Arabic"><input dir="rtl" maxLength={80} className={inputClass} {...bind('titleAr')} /></Field>
                        <Field label="Message in Arabic"><textarea dir="rtl" rows={3} maxLength={240} className={inputClass} {...bind('bodyAr')} /></Field>
                    </div>
                </div>
                <p className="text-xs text-slate-400">Each person gets their own language. If you write only one, everyone gets that one.</p>

                <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Language">
                        <select className={inputClass} {...bind('language')}>
                            <option value="all">Everyone</option>
                            <option value="en">English users</option>
                            <option value="ar">Arabic users</option>
                        </select>
                    </Field>
                    <Field label="City">
                        <select className={inputClass} {...bind('place')}>
                            <option value="all">All cities</option>
                            {data.places.map(p => <option key={p.key} value={p.key}>{p.name} ({p.count})</option>)}
                        </select>
                    </Field>
                    <Field label="Opens" hint="Leave empty to open the app."><input placeholder="https://" className={inputClass} {...bind('url')} /></Field>
                    <Field label="Send at" hint="Leave empty to send now."><input type="datetime-local" className={`${inputClass} [color-scheme:dark]`} {...bind('when')} /></Field>
                </div>

                {confirming && (
                    <p className="text-sm text-amber-200">
                        This goes to {target}{form.when ? ` on ${formatDate(new Date(form.when).getTime())}` : ' now and cannot be undone'}.
                    </p>
                )}
                <div className="flex flex-wrap items-center gap-3">
                    <button type="submit" disabled={busy || (!form.titleEn.trim() && !form.titleAr.trim())} className={primaryButton}>
                        {confirming ? (form.when ? 'Confirm schedule' : 'Confirm and send') : (form.when ? 'Schedule' : 'Send')}
                    </button>
                    {confirming
                        ? <button type="button" onClick={() => setConfirming(false)} className={plainButton}>Go back</button>
                        : <button type="button" onClick={test} disabled={busy} className={plainButton}>Test on this device</button>}
                    <Notice value={notice} />
                </div>
            </form>
        </Panel>
    );
};

export default Composer;
