// GET /api/tick: called every minute by an external scheduler with "Authorization: Bearer <CRON_SECRET>".
// Sends the prayer alerts and scheduled broadcasts that came due since the previous call.
import { pipeline, redis, parse } from './_lib/redis.js';
import { loadSubscribers, parsePlace, readApp } from './_lib/store.js';
import { sendAll } from './_lib/push.js';
import { claimScheduled, sendBroadcast } from './_lib/broadcast.js';
import { upcomingPrayers } from './_lib/times.js';
import { prayerPayload } from './_lib/messages.js';
import { json, safeEqual } from './_lib/http.js';

const MAX_LATE_MS = 5 * 60000; // after an outage, older alerts are dropped instead of sent late
const REBUILD_MS = 4 * 3600000;
const RETRY_MS = 10 * 60000;
const REBUILD_PER_TICK = 40;
const REMINDERS = [0, 5, 10, 15, 30];

/** Alerts due in (from, now]: [{ place, minutes, prayer, time, date }]. */
const dueAlerts = (agenda, places, from, now) =>
    places.flatMap(place => (agenda[place]?.events || []).flatMap(([at, prayer, time, date]) =>
        REMINDERS
            .filter(minutes => at - minutes * 60000 > from && at - minutes * 60000 <= now)
            .map(minutes => ({ place, minutes, prayer, time, date }))));

const sendPrayers = async (due) => {
    if (!due.length) return null;
    const subscribers = await loadSubscribers([...new Set(due.map(d => d.place))]);
    const jobs = due.flatMap(alert => subscribers
        .filter(s => s.place === alert.place && s.prayers?.includes(alert.prayer)
            && (alert.minutes === 0 || s.reminder === alert.minutes))
        .map(s => ({
            subscriber: s,
            payload: prayerPayload(alert, parsePlace(alert.place), s),
            ttl: Math.max(300, alert.minutes * 60),
        })));
    return sendAll(jobs, 'prayer');
};

const sendScheduled = async (ids) => {
    let count = 0;
    for (const id of ids) {
        if (!await claimScheduled(id)) continue;
        const [value] = await pipeline([['GET', `at:broadcast:${id}`], ['DEL', `at:broadcast:${id}`]]);
        const broadcast = parse(value);
        if (!broadcast) continue;
        await sendBroadcast(broadcast, id);
        count++;
    }
    return count;
};

const refreshAgenda = async (agenda, places, now) => {
    const stale = places.filter(p => !(agenda[p]?.next > now)).slice(0, REBUILD_PER_TICK);
    const removed = Object.keys(agenda).filter(p => !places.includes(p));
    if (!stale.length && !removed.length) return;

    for (const p of removed) delete agenda[p];
    for (let i = 0; i < stale.length; i += 8) {
        await Promise.all(stale.slice(i, i + 8).map(async (key) => {
            try {
                const place = parsePlace(key);
                agenda[key] = { next: now + REBUILD_MS, events: place ? await upcomingPrayers(place, now) : [] };
            } catch (e) {
                console.error(key, e.message);
                agenda[key] = { next: now + RETRY_MS, events: agenda[key]?.events || [], failed: true };
            }
        }));
    }
    await redis('SET', 'at:agenda', JSON.stringify(agenda));
};

export async function GET(request) {
    const secret = process.env.CRON_SECRET;
    if (!secret || !safeEqual(request.headers.get('authorization') || '', `Bearer ${secret}`)) {
        return json({ error: 'Unauthorized' }, 401);
    }
    const now = Date.now();
    try {
        // Reading and replacing the last time in one step gives overlapping calls separate windows
        const [previous, [agendaJson, appJson], places, scheduled] = await pipeline([
            ['SET', 'at:tick', now, 'GET'],
            ['MGET', 'at:agenda', 'at:app'],
            ['SMEMBERS', 'at:places'],
            ['ZRANGEBYSCORE', 'at:scheduled', 0, now],
        ]);
        const agenda = parse(agendaJson, {});
        const from = Math.max(Number(previous) || now - 60000, now - MAX_LATE_MS);

        const prayers = readApp(appJson).prayerPush
            ? await sendPrayers(dueAlerts(agenda, places, from, now))
            : null;
        const broadcasts = await sendScheduled(scheduled);
        await refreshAgenda(agenda, places, now);
        return json({ ok: true, prayers, broadcasts });
    } catch (e) {
        console.error(e.message);
        return json({ error: 'Tick failed' }, 500);
    }
}
