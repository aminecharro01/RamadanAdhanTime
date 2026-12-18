// GET /api/config: public settings read by the app when it opens.
import { redis, redisConfigured } from './_lib/redis.js';
import { readApp } from './_lib/store.js';
import { pushConfigured } from './_lib/push.js';
import { json } from './_lib/http.js';

export async function GET() {
    let announcement = null;
    if (redisConfigured()) {
        try { announcement = readApp(await redis('GET', 'at:app')).announcement; } catch (e) { console.error(e.message); }
    }
    return json(
        { pushKey: pushConfigured() && redisConfigured() ? process.env.VAPID_PUBLIC_KEY : null, announcement },
        200,
        { 'Cache-Control': 'public, max-age=0, s-maxage=60' },
    );
}
