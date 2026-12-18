import { pipeline, redis } from './redis.js';
import { loadAllSubscribers, loadSubscribers } from './store.js';
import { sendAll } from './push.js';

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** Links may point to a page of the app ("/...") or to an https site; null when invalid. */
export const cleanUrl = (value) => {
    const url = text(value, 500);
    if (!url) return '/';
    if (/^\/(?![/\\])/.test(url)) return url;
    try { return new URL(url).protocol === 'https:' ? url : null; } catch { return null; }
};

/** Validates dashboard input; returns { error } or { broadcast }. */
export const cleanBroadcast = (input) => {
    const broadcast = {
        titleEn: text(input.titleEn, 80), bodyEn: text(input.bodyEn, 240),
        titleAr: text(input.titleAr, 80), bodyAr: text(input.bodyAr, 240),
        url: cleanUrl(input.url),
        language: ['en', 'ar'].includes(input.language) ? input.language : 'all',
        place: text(input.place, 40) || 'all',
    };
    if (!broadcast.titleEn && !broadcast.titleAr) return { error: 'Write a title in at least one language.' };
    if (broadcast.url === null) return { error: 'The link must start with / or https://' };
    return { broadcast };
};

/** Uses the subscriber's language when it was written, otherwise the other one. */
export const broadcastPayload = (b, lang, tag) => {
    const ar = lang === 'ar' ? Boolean(b.titleAr) : !b.titleEn;
    return { title: ar ? b.titleAr : b.titleEn, body: ar ? b.bodyAr : b.bodyEn, url: b.url, tag, lang: ar ? 'ar' : 'en' };
};

export const sendBroadcast = async (b, id) => {
    const subscribers = (b.place === 'all' ? await loadAllSubscribers() : await loadSubscribers([b.place]))
        .filter(s => b.language === 'all' || s.lang === b.language);
    const result = await sendAll(
        subscribers.map(s => ({ subscriber: s, payload: broadcastPayload(b, s.lang, `news-${id}`), ttl: 86400 })),
        'broadcast',
    );
    const entry = { ...b, id, sentAt: Date.now(), ...result };
    await pipeline([['LPUSH', 'at:history', JSON.stringify(entry)], ['LTRIM', 'at:history', 0, 49]]);
    return entry;
};

/** True for the single caller allowed to send a scheduled broadcast. */
export const claimScheduled = async (id) => (await redis('ZREM', 'at:scheduled', id)) === 1;
