// Exact instants of upcoming prayers.
//
// The UTC offset comes from the sources themselves, not from the server's timezone tables:
// Morocco moves between GMT and GMT+1 by decree, and those tables can be out of date.
const HABOUS = 'https://www.habous.gov.ma/data';
const ALADHAN = 'https://api.aladhan.com/v1';
const COLS = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
export const PRAYERS = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
const DAY_MS = 86400000;
const HORIZON_MS = 36 * 3600000;
const CACHE_MS = 3 * 3600000;

const cache = new Map(); // key -> { at, promise }
const cached = (key, load) => {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.promise;
    const promise = load();
    cache.set(key, { at: Date.now(), promise });
    promise.catch(() => cache.delete(key));
    return promise;
};

/** "GMT" -> 0, "GMT+1" -> 60; null when the format is not recognised. */
export const parseOffset = (fuseau) => {
    const m = /^\s*(?:GMT|UTC)\s*(?:([+-])\s*(\d{1,2})(?::?(\d{2}))?)?\s*$/i.exec(fuseau || '');
    if (!m) return null;
    return (m[1] === '-' ? -1 : 1) * (Number(m[2] || 0) * 60 + Number(m[3] || 0));
};

/** The file is `(window.X = ...).push({json})`: only the JSON is read, nothing is executed. */
const parseHabousFile = (text) => {
    const data = JSON.parse(text.slice(text.indexOf('.push(') + 6, text.lastIndexOf(')')));
    if (!Array.isArray(data.villes)) throw new Error('Unexpected Habous file content');
    return data;
};

const habousMonth = (month) => cached(`h:${month}`, async () => {
    const res = await fetch(`${HABOUS}/horaires-${month}.js`, { signal: AbortSignal.timeout(12000) });
    if (res.status === 404) return null; // not published yet
    if (!res.ok) throw new Error(`Habous answered ${res.status}`);
    const text = await res.text();
    return text.includes('.push(') ? parseHabousFile(text) : null;
});

const aladhanMonth = (month, { lat, lng }) => cached(`a:${month}:${lat},${lng}`, async () => {
    const [y, m] = month.split('-').map(Number);
    const query = new URLSearchParams({ latitude: lat, longitude: lng, method: 21, iso8601: true });
    const res = await fetch(`${ALADHAN}/calendar/${y}/${m}?${query}`, { signal: AbortSignal.timeout(12000) });
    if (!res.ok) throw new Error(`Aladhan answered ${res.status}`);
    return (await res.json()).data;
});

/** [{ at, prayer, time, date }] for one calendar day ("yyyy-mm-dd") of a place. */
const dayEvents = async (place, date) => {
    const month = date.slice(0, 7);
    const dayIndex = Number(date.slice(8)) - 1;

    if (place.cityId) {
        const data = await habousMonth(month).catch((e) => { console.error(e.message); return null; });
        const row = data?.villes.find(v => v.c === place.cityId)?.h?.[dayIndex];
        const offset = parseOffset(data?.fuseau);
        if (row?.length >= COLS.length && offset !== null) {
            return PRAYERS.map((prayer) => {
                const time = row[COLS.indexOf(prayer)];
                return { at: Date.parse(`${date}T${time}:00Z`) - offset * 60000, prayer, time, date };
            });
        }
    }

    const { timings } = (await aladhanMonth(month, place))[dayIndex];
    return PRAYERS.map((prayer) => {
        const iso = timings[prayer].split(' ')[0];
        return { at: Date.parse(iso), prayer, time: iso.slice(11, 16), date };
    });
};

/** Prayers of a place for the next 36 hours, as compact [at, prayer, time, date] rows. */
export const upcomingPrayers = async (place, now = Date.now()) => {
    const dates = [-1, 0, 1, 2].map(d => new Date(now + d * DAY_MS).toISOString().slice(0, 10));
    const days = await Promise.all(dates.map(d => dayEvents(place, d)));
    const events = days.flat();
    if (events.some(e => !Number.isFinite(e.at))) throw new Error(`Unreadable times for ${place.key}`);
    return events
        .filter(e => e.at > now - 3600000 && e.at < now + HORIZON_MS)
        .map(e => [e.at, e.prayer, e.time, e.date]);
};
