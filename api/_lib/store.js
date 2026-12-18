// Redis layout (every key starts with "at:"):
//   at:places            set of place keys that have subscribers
//   at:subs:<place>      hash  subscriber id -> subscriber JSON
//   at:where             hash  subscriber id -> place key
//   at:agenda            JSON  upcoming prayer instants per place
//   at:app               JSON  switches and in-app announcement set in the dashboard
//   at:tick              time of the last scheduler call (ms)
//   at:scheduled         zset  broadcast id, scored by send time
//   at:broadcast:<id>    JSON  a scheduled broadcast
//   at:history           list  broadcasts already sent
//   at:stats:<day>       hash  counters of the day (UTC)
import { pipeline, redis, toObject, parse } from './redis.js';
import { cities } from '../../src/data/cities.js';

const cityById = new Map(cities.filter(c => c.id).map(c => [c.id, c]));

/** Place keys: "c:1" = Habous city, "g:48.9,2.4" = rounded position elsewhere. */
export const parsePlace = (key) => {
    const c = /^c:(\d{1,4})$/.exec(key);
    if (c) {
        const city = cityById.get(Number(c[1]));
        return city ? { key, cityId: city.id, lat: city.lat, lng: city.lng, name: city.name, nameAr: city.nameAr } : null;
    }
    const g = /^g:(-?\d{1,2}\.\d),(-?\d{1,3}\.\d)$/.exec(key);
    if (g && Math.abs(g[1]) <= 90 && Math.abs(g[2]) <= 180) {
        return { key, cityId: null, lat: Number(g[1]), lng: Number(g[2]), name: null, nameAr: null };
    }
    return null;
};

export const saveSubscriber = async (id, place, subscriber) => {
    const previous = await redis('HGET', 'at:where', id);
    const moved = previous && previous !== place;
    const results = await pipeline([
        ['HSET', `at:subs:${place}`, id, JSON.stringify(subscriber)],
        ['HSET', 'at:where', id, place],
        ['SADD', 'at:places', place],
        ...(moved ? [['HDEL', `at:subs:${previous}`, id], ['HLEN', `at:subs:${previous}`]] : []),
    ]);
    if (moved && results[4] === 0) await redis('SREM', 'at:places', previous);
};

/** Removes subscribers given as [{ id, place }] and forgets places left empty. */
export const removeSubscribers = async (list) => {
    if (!list.length) return;
    await pipeline(list.flatMap(({ id, place }) => [['HDEL', `at:subs:${place}`, id], ['HDEL', 'at:where', id]]));
    const places = [...new Set(list.map(s => s.place))];
    const sizes = await pipeline(places.map(p => ['HLEN', `at:subs:${p}`]));
    const empty = places.filter((_, i) => sizes[i] === 0);
    if (empty.length) await redis('SREM', 'at:places', ...empty);
};

export const loadSubscribers = async (places) => {
    const hashes = await pipeline(places.map(p => ['HGETALL', `at:subs:${p}`]));
    return hashes.flatMap((flat, i) =>
        Object.entries(toObject(flat)).map(([id, value]) => ({ ...parse(value, {}), id, place: places[i] }))
    ).filter(s => s.sub?.endpoint);
};

export const loadAllSubscribers = async () => loadSubscribers(await redis('SMEMBERS', 'at:places'));

const DEFAULT_APP = { prayerPush: true, announcement: null };
export const readApp = (value) => ({ ...DEFAULT_APP, ...parse(value, {}) });

export const dayKey = (ms = Date.now()) => new Date(ms).toISOString().slice(0, 10);

export const addStats = async (counts) => {
    const key = `at:stats:${dayKey()}`;
    const commands = Object.entries(counts).filter(([, n]) => n > 0).map(([field, n]) => ['HINCRBY', key, field, n]);
    if (commands.length) await pipeline([...commands, ['EXPIRE', key, 40 * 86400]]);
};
