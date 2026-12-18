// Dashboard API. GET returns everything the dashboard shows; POST runs one action.
import { createHmac, randomUUID } from 'node:crypto';
import { pipeline, redis, redisConfigured, parse, toObject } from './_lib/redis.js';
import { dayKey, loadAllSubscribers, loadSubscribers, parsePlace, readApp } from './_lib/store.js';
import { pushConfigured, sendAll } from './_lib/push.js';
import { broadcastPayload, cleanBroadcast, cleanUrl, sendBroadcast } from './_lib/broadcast.js';
import { clientIp, json, readJson, safeEqual, sha256 } from './_lib/http.js';

const COOKIE = 'at_admin';
const SESSION_S = 12 * 3600;
const MIN_PASSWORD = 12;
const MAX_ATTEMPTS = 8;

const passwordReady = () => (process.env.ADMIN_PASSWORD || '').length >= MIN_PASSWORD;

// Tied to the password, so changing it signs everyone out
const sign = (expires) =>
    createHmac('sha256', sha256(`session:${process.env.ADMIN_PASSWORD}:${process.env.VAPID_PRIVATE_KEY}`))
        .update(String(expires)).digest('hex');

const signedIn = (request) => {
    if (!passwordReady()) return false;
    const value = /(?:^|;\s*)at_admin=(\d+)\.([0-9a-f]{64})/.exec(request.headers.get('cookie') || '');
    return Boolean(value) && Number(value[1]) > Date.now() && safeEqual(value[2], sign(value[1]));
};

const cookie = (value, maxAge) => ({
    'Set-Cookie': `${COOKIE}=${value}; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${process.env.VERCEL ? '; Secure' : ''}`,
});

const sameOrigin = (request) => {
    const host = request.headers.get('x-forwarded-host') || request.headers.get('host');
    try { return new URL(request.headers.get('origin')).host === host; } catch { return false; }
};

const login = async (request, body) => {
    if (!passwordReady()) return json({ error: `Set ADMIN_PASSWORD (${MIN_PASSWORD} characters or more) in Vercel first.` }, 503);
    const key = `at:login:${sha256(clientIp(request)).slice(0, 24)}`;
    const [attempts] = await pipeline([['INCR', key], ['EXPIRE', key, 900, 'NX']]);
    if (attempts > MAX_ATTEMPTS) return json({ error: 'Too many attempts. Try again in 15 minutes.' }, 429);
    if (!safeEqual(body.password || '', process.env.ADMIN_PASSWORD)) return json({ error: 'Wrong password.' }, 401);
    await redis('DEL', key);
    const expires = Date.now() + SESSION_S * 1000;
    return json({ ok: true }, 200, cookie(`${expires}.${sign(expires)}`, SESSION_S));
};

const countBy = (list, pick) => {
    const out = {};
    for (const item of list) out[pick(item)] = (out[pick(item)] || 0) + 1;
    return out;
};

const overview = async () => {
    const days = Array.from({ length: 14 }, (_, i) => dayKey(Date.now() - (13 - i) * 86400000));
    const [subscribers, [tick, agendaJson, appJson, history, scheduledIds, ...stats]] = await Promise.all([
        loadAllSubscribers(),
        pipeline([
            ['GET', 'at:tick'], ['GET', 'at:agenda'], ['GET', 'at:app'],
            ['LRANGE', 'at:history', 0, 49], ['ZRANGE', 'at:scheduled', 0, -1],
            ...days.map(d => ['HGETALL', `at:stats:${d}`]),
        ]),
    ]);
    const agenda = parse(agendaJson, {});
    const scheduled = scheduledIds.length ? await redis('MGET', ...scheduledIds.map(id => `at:broadcast:${id}`)) : [];

    return {
        pushReady: pushConfigured(),
        lastTick: Number(tick) || null,
        now: Date.now(),
        total: subscribers.length,
        installed: subscribers.filter(s => s.installed).length,
        active: subscribers.filter(s => s.seen > Date.now() - 7 * 86400000).length,
        languages: countBy(subscribers, s => s.lang),
        platforms: countBy(subscribers, s => s.platform),
        places: Object.entries(countBy(subscribers, s => s.place))
            .map(([key, count]) => ({
                key, count, name: parsePlace(key)?.name || key.slice(2),
                timesOk: Boolean(agenda[key]) && !agenda[key].failed,
            }))
            .sort((a, b) => b.count - a.count),
        days: days.map((date, i) => {
            const s = toObject(stats[i]);
            return { date, prayer: Number(s.prayer) || 0, broadcast: Number(s.broadcast) || 0, failed: Number(s.failed) || 0 };
        }),
        history: history.map(h => parse(h)).filter(Boolean),
        scheduled: scheduled.map(s => parse(s)).filter(Boolean),
        app: readApp(appJson),
    };
};

const updateApp = async (change) => {
    const app = { ...readApp(await redis('GET', 'at:app')), ...change };
    await redis('SET', 'at:app', JSON.stringify(app));
    return json({ ok: true, app });
};

const actions = {
    send: async (body) => {
        if (!pushConfigured()) return json({ error: 'The push keys are missing in Vercel.' }, 503);
        const { error, broadcast } = cleanBroadcast(body);
        if (error) return json({ error }, 400);
        const id = randomUUID();
        if (!body.sendAt) return json({ ok: true, result: await sendBroadcast(broadcast, id) });

        const at = Number(body.sendAt);
        if (!(at > Date.now()) || at > Date.now() + 366 * 86400000) return json({ error: 'Choose a time in the future.' }, 400);
        await pipeline([
            ['SET', `at:broadcast:${id}`, JSON.stringify({ ...broadcast, id, sendAt: at })],
            ['ZADD', 'at:scheduled', at, id],
        ]);
        return json({ ok: true, scheduled: at });
    },

    test: async (body) => {
        if (!pushConfigured()) return json({ error: 'The push keys are missing in Vercel.' }, 503);
        const { error, broadcast } = cleanBroadcast(body);
        if (error) return json({ error }, 400);
        const id = sha256(String(body.endpoint));
        const place = await redis('HGET', 'at:where', id);
        const subscriber = place && (await loadSubscribers([place])).find(s => s.id === id);
        if (!subscriber) return json({ error: 'This browser is not subscribed. Open the app here and enable notifications first.' }, 404);
        const langs = ['en', 'ar'].filter(l => (l === 'ar' ? broadcast.titleAr : broadcast.titleEn));
        const result = await sendAll(
            langs.map(l => ({ subscriber, payload: broadcastPayload(broadcast, l, `test-${l}`), ttl: 300 })), 'test',
        );
        return result.sent ? json({ ok: true, result }) : json({ error: 'The push service refused the test. If you just enabled notifications, try again in a minute.' }, 502);
    },

    cancel: async (body) => {
        const id = String(body.id);
        const [removed] = await pipeline([['ZREM', 'at:scheduled', id], ['DEL', `at:broadcast:${id}`]]);
        return removed ? json({ ok: true }) : json({ error: 'Already sent or cancelled.' }, 404);
    },

    prayerPush: (body) => updateApp({ prayerPush: body.enabled === true }),

    announcement: (body) => {
        const clean = (v) => (typeof v === 'string' ? v.trim().slice(0, 240) : '');
        const [en, ar] = [clean(body.en), clean(body.ar)];
        const url = body.url ? cleanUrl(body.url) : '';
        if (url === null) return json({ error: 'The link must start with / or https://' }, 400);
        return updateApp({ announcement: en || ar ? { id: randomUUID(), en, ar, url } : null });
    },
};

const guarded = async (run) => {
    if (!redisConfigured()) return json({ error: 'Connect the Upstash Redis database in Vercel first.' }, 503);
    try {
        return await run();
    } catch (e) {
        console.error(e.message);
        return json({ error: 'The server could not complete this. Try again.' }, 503);
    }
};

export async function GET(request) {
    if (!signedIn(request)) return json({ error: 'Sign in first.' }, 401);
    return guarded(async () => json(await overview()));
}

export async function POST(request) {
    if (!sameOrigin(request)) return json({ error: 'Forbidden' }, 403);
    const body = await readJson(request);
    if (!body) return json({ error: 'Invalid request' }, 400);
    return guarded(async () => {
        if (body.action === 'login') return login(request, body);
        if (body.action === 'logout') return json({ ok: true }, 200, cookie('', 0));
        if (!signedIn(request)) return json({ error: 'Sign in first.' }, 401);
        if (!Object.hasOwn(actions, body.action)) return json({ error: 'Unknown action' }, 400);
        return actions[body.action](body);
    });
}
