// POST /api/subscribe: save or refresh this device. DELETE: forget it.
import { pipeline, redis } from './_lib/redis.js';
import { parsePlace, removeSubscribers, saveSubscriber } from './_lib/store.js';
import { isPushEndpoint } from './_lib/push.js';
import { PRAYERS } from './_lib/times.js';
import { clientIp, json, readJson, sha256 } from './_lib/http.js';

const REMINDERS = [0, 5, 10, 15, 30];
const PLATFORMS = ['android', 'ios', 'desktop'];
const KEY = /^[A-Za-z0-9_-]{16,200}={0,2}$/;
const MAX_PER_HOUR = 300; // mobile networks share one address between many phones

const tooMany = async (request) => {
    const key = `at:rate:${sha256(clientIp(request)).slice(0, 24)}`;
    const [count] = await pipeline([['INCR', key], ['EXPIRE', key, 3600, 'NX']]);
    return count > MAX_PER_HOUR;
};

const failure = (e) => {
    console.error(e.message);
    return json({ error: 'Storage unavailable' }, 503);
};

export async function POST(request) {
    const body = await readJson(request);
    const sub = body?.subscription;
    const place = typeof body?.place === 'string' ? parsePlace(body.place) : null;
    if (!place || typeof sub?.endpoint !== 'string' || sub.endpoint.length > 1000 || !isPushEndpoint(sub.endpoint)
        || !KEY.test(sub.keys?.p256dh) || !KEY.test(sub.keys?.auth)) {
        return json({ error: 'Invalid subscription' }, 400);
    }
    try {
        if (await tooMany(request)) return json({ error: 'Too many requests' }, 429);
        await saveSubscriber(sha256(sub.endpoint), place.key, {
            sub: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } },
            lang: body.lang === 'ar' ? 'ar' : 'en',
            prayers: Array.isArray(body.prayers) ? PRAYERS.filter(p => body.prayers.includes(p)) : PRAYERS,
            reminder: REMINDERS.includes(body.reminder) ? body.reminder : 0,
            h24: body.h24 === true,
            platform: PLATFORMS.includes(body.platform) ? body.platform : 'desktop',
            installed: body.installed === true,
            seen: Date.now(),
        });
        return json({ ok: true });
    } catch (e) {
        return failure(e);
    }
}

export async function DELETE(request) {
    const body = await readJson(request);
    if (typeof body?.endpoint !== 'string') return json({ error: 'Invalid request' }, 400);
    try {
        const id = sha256(body.endpoint);
        const place = await redis('HGET', 'at:where', id);
        if (place) await removeSubscribers([{ id, place }]);
        return json({ ok: true });
    } catch (e) {
        return failure(e);
    }
}
