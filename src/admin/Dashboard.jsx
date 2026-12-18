import { useCallback, useEffect, useState } from 'react';
import { loadOverview, runAction } from './api';
import Composer from './Composer';
import { Field, Notice, Panel } from './ui';
import { formatDate, inputClass, plainButton, primaryButton } from './shared';

const REFRESH_MS = 60000;
const TICK_LATE_MS = 5 * 60000;
const PLATFORM_NAMES = { android: 'Android', ios: 'iPhone / iPad', desktop: 'Computer' };
const LANGUAGE_NAMES = { en: 'English', ar: 'Arabic' };

const Login = ({ onDone, initialError }) => {
    const [password, setPassword] = useState('');
    const [error, setError] = useState(initialError);
    const [busy, setBusy] = useState(false);

    const submit = async (e) => {
        e.preventDefault();
        setBusy(true);
        setError('');
        try {
            await runAction('login', { password });
            await onDone();
        } catch (err) {
            setError(err.message);
            setBusy(false);
        }
    };

    return (
        <form onSubmit={submit} className="mx-auto mt-24 w-full max-w-sm space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-6">
            <img src="/logo.png?v=2" alt="" width="56" height="56" />
            <h1 className="text-xl font-semibold">AdhanTime dashboard</h1>
            <Field label="Password">
                <input type="password" autoComplete="current-password" autoFocus required className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            <button disabled={busy} className={primaryButton}>Sign in</button>
            <Notice value={error && { ok: false, text: error }} />
        </form>
    );
};

const Stat = ({ label, value, detail }) => (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
        <p className="text-sm text-slate-400">{label}</p>
        <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
        {detail && <p className="mt-1 text-xs text-slate-400">{detail}</p>}
    </div>
);

/** What needs attention before alerts can go out. */
const Health = ({ data }) => {
    const problems = [];
    if (!data.pushReady) problems.push('The push keys are missing in Vercel, so nothing can be sent.');
    if (!data.lastTick) problems.push('The scheduler has never called the server: prayer alerts and scheduled notifications will not go out.');
    else if (data.now - data.lastTick > TICK_LATE_MS) problems.push(`The scheduler stopped. Last call: ${formatDate(data.lastTick)}.`);
    const failing = data.places.filter(p => !p.timesOk);
    if (data.lastTick && failing.length) problems.push(`Prayer times not loaded yet for: ${failing.map(p => p.name).join(', ')}.`);

    if (!problems.length) return <p className="text-sm text-emerald-300">Everything is running. Last scheduler call: {formatDate(data.lastTick)}.</p>;
    return (
        <ul className="space-y-1 rounded-xl border border-red-400/40 bg-red-950/40 p-4 text-sm text-red-100">
            {problems.map(p => <li key={p}>{p}</li>)}
        </ul>
    );
};

const Activity = ({ days }) => {
    const max = Math.max(1, ...days.map(d => d.prayer + d.broadcast));
    return (
        <Panel title="Notifications sent, last 14 days">
            <table className="w-full text-sm">
                <thead className="text-left text-slate-400">
                    <tr><th className="pb-2 font-normal">Day</th><th className="w-2/5 pb-2" /><th className="pb-2 ps-3 text-right font-normal">Prayer</th><th className="pb-2 ps-3 text-right font-normal">Other</th><th className="pb-2 ps-3 text-right font-normal">Failed</th></tr>
                </thead>
                <tbody className="tabular-nums">
                    {days.toReversed().map(d => (
                        <tr key={d.date}>
                            <td className="whitespace-nowrap py-1 pe-3">{d.date.slice(8)}/{d.date.slice(5, 7)}</td>
                            <td><div className="h-2 rounded-sm bg-amber-300" style={{ width: `${((d.prayer + d.broadcast) / max) * 100}%` }} /></td>
                            <td className="text-right">{d.prayer}</td>
                            <td className="text-right">{d.broadcast}</td>
                            <td className={`text-right ${d.failed ? 'text-red-300' : 'text-slate-500'}`}>{d.failed}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </Panel>
    );
};

const Breakdown = ({ title, rows }) => (
    <Panel title={title}>
        {rows.length ? (
            <ul className="max-h-64 space-y-2 overflow-y-auto text-sm">
                {rows.map(([name, count]) => (
                    <li key={name} className="flex justify-between gap-3"><span>{name}</span><span className="tabular-nums text-slate-300">{count}</span></li>
                ))}
            </ul>
        ) : <p className="text-sm text-slate-400">No subscribers yet.</p>}
    </Panel>
);

const AppControls = ({ app, onDone }) => {
    const [form, setForm] = useState({ en: app.announcement?.en || '', ar: app.announcement?.ar || '', url: app.announcement?.url || '' });
    const [notice, setNotice] = useState(null);
    const [busy, setBusy] = useState(false);
    const bind = (name) => ({ value: form[name], onChange: (e) => setForm(f => ({ ...f, [name]: e.target.value })) });

    const run = async (action, body, text) => {
        setBusy(true);
        try {
            await runAction(action, body);
            setNotice({ ok: true, text });
            onDone();
        } catch (e) {
            setNotice({ ok: false, text: e.message });
        }
        setBusy(false);
    };

    return (
        <Panel title="App controls">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                    <p className="text-sm">Prayer alerts are {app.prayerPush ? 'on' : 'paused for everyone'}</p>
                    <p className="text-xs text-slate-400">Pausing stops the server's alerts. An open app still alerts by itself.</p>
                </div>
                <button
                    disabled={busy}
                    onClick={() => run('prayerPush', { enabled: !app.prayerPush }, app.prayerPush ? 'Prayer alerts paused.' : 'Prayer alerts are on again.')}
                    className={plainButton}
                >
                    {app.prayerPush ? 'Pause prayer alerts' : 'Resume prayer alerts'}
                </button>
            </div>

            <form onSubmit={(e) => { e.preventDefault(); run('announcement', form, 'Announcement published. It can take a minute to appear.'); }} className="mt-4 space-y-3">
                <p className="text-sm">Announcement on the home page {app.announcement ? '(published)' : '(none now)'}</p>
                <Field label="English"><textarea rows={2} maxLength={240} className={inputClass} {...bind('en')} /></Field>
                <Field label="Arabic"><textarea dir="rtl" rows={2} maxLength={240} className={inputClass} {...bind('ar')} /></Field>
                <Field label="Link (optional)"><input placeholder="https://" className={inputClass} {...bind('url')} /></Field>
                <div className="flex flex-wrap items-center gap-3">
                    <button disabled={busy || (!form.en.trim() && !form.ar.trim())} className={primaryButton}>Publish</button>
                    {app.announcement && (
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => { setForm({ en: '', ar: '', url: '' }); run('announcement', {}, 'Announcement removed.'); }}
                            className={plainButton}
                        >
                            Remove
                        </button>
                    )}
                    <Notice value={notice} />
                </div>
            </form>
        </Panel>
    );
};

const audienceText = (b, places) => {
    const city = b.place === 'all' ? 'All cities' : places.find(p => p.key === b.place)?.name || b.place.slice(2);
    return `${city}, ${b.language === 'all' ? 'all languages' : LANGUAGE_NAMES[b.language]}`;
};

const Scheduled = ({ data, onDone }) => {
    const [notice, setNotice] = useState(null);
    const cancel = async (id) => {
        try { await runAction('cancel', { id }); setNotice({ ok: true, text: 'Cancelled.' }); } catch (e) { setNotice({ ok: false, text: e.message }); }
        onDone();
    };
    return (
        <Panel title="Scheduled">
            {data.scheduled.length ? (
                <ul className="divide-y divide-slate-800">
                    {data.scheduled.map(b => (
                        <li key={b.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                            <div className="min-w-0">
                                <p className="truncate" dir="auto">{b.titleEn || b.titleAr}</p>
                                <p className="text-xs text-slate-400">{formatDate(b.sendAt)} · {audienceText(b, data.places)}</p>
                            </div>
                            <button onClick={() => cancel(b.id)} className={plainButton}>Cancel</button>
                        </li>
                    ))}
                </ul>
            ) : <p className="text-sm text-slate-400">Nothing scheduled. Set “Send at” when you write a notification.</p>}
            <Notice value={notice} />
        </Panel>
    );
};

const History = ({ data }) => (
    <Panel title="Sent">
        {data.history.length ? (
            <ul className="max-h-96 divide-y divide-slate-800 overflow-y-auto">
                {data.history.map(b => (
                    <li key={b.id} className="py-3 text-sm">
                        <p className="break-words" dir="auto">{b.titleEn || b.titleAr}</p>
                        <p className="text-xs text-slate-400">
                            {formatDate(b.sentAt)} · {audienceText(b, data.places)} · {b.sent} sent{b.failed ? `, ${b.failed} failed` : ''}{b.removed ? `, ${b.removed} no longer subscribed` : ''}
                        </p>
                    </li>
                ))}
            </ul>
        ) : <p className="text-sm text-slate-400">Nothing sent yet.</p>}
    </Panel>
);

const Dashboard = () => {
    const [data, setData] = useState(null);
    const [signedOut, setSignedOut] = useState(false);
    const [error, setError] = useState('');

    const refresh = useCallback(async () => {
        try {
            setData(await loadOverview());
            setSignedOut(false);
            setError('');
        } catch (e) {
            if (e.status === 401) { setSignedOut(true); setData(null); } else setError(e.message);
        }
    }, []);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- state changes only after the request
        refresh();
        const timer = setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, REFRESH_MS);
        return () => clearInterval(timer);
    }, [refresh]);

    const logout = async () => {
        await runAction('logout').catch(() => { /* the session still expires by itself */ });
        refresh();
    };

    return (
        <div className="min-h-screen w-full bg-slate-950 px-4 py-6 font-sans text-slate-100 sm:px-8">
            {signedOut ? <Login onDone={refresh} initialError={error} /> : !data ? (
                <p className="mt-24 text-center text-sm text-slate-300">{error || 'Loading…'}</p>
            ) : (
                <div className="mx-auto max-w-6xl space-y-5">
                    <header className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                            <img src="/logo.png?v=2" alt="" width="40" height="40" />
                            <h1 className="text-xl font-semibold">AdhanTime dashboard</h1>
                        </div>
                        <div className="flex gap-2">
                            <a href="/" className={plainButton}>Open the app</a>
                            <button onClick={logout} className={plainButton}>Sign out</button>
                        </div>
                    </header>

                    <Health data={data} />
                    <Notice value={error && { ok: false, text: error }} />

                    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                        <Stat label="Subscribed devices" value={data.total} />
                        <Stat label="Opened this week" value={data.active} />
                        <Stat label="Installed as an app" value={data.installed} />
                        <Stat label="Cities" value={data.places.length} />
                    </div>

                    <div className="grid items-start gap-5 lg:grid-cols-[3fr_2fr]">
                        <div className="space-y-5">
                            <Composer data={data} onDone={refresh} />
                            <Scheduled data={data} onDone={refresh} />
                            <History data={data} />
                            <Activity days={data.days} />
                        </div>
                        <div className="space-y-5">
                            <AppControls app={data.app} onDone={refresh} />
                            <Breakdown title="Cities" rows={data.places.map(p => [p.name, p.count])} />
                            <Breakdown title="Devices" rows={Object.entries(data.platforms).map(([k, n]) => [PLATFORM_NAMES[k] || k, n])} />
                            <Breakdown title="Languages" rows={Object.entries(data.languages).map(([k, n]) => [LANGUAGE_NAMES[k] || k, n])} />
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Dashboard;
