// Minimal Upstash Redis REST client (the variables are added by Vercel's Upstash integration).
const url = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

export const redisConfigured = () => Boolean(url() && token());

/** Runs several commands in one request and returns their results in order. */
export const pipeline = async (commands) => {
    if (!commands.length) return [];
    if (!redisConfigured()) throw new Error('Redis is not configured');
    const res = await fetch(`${url().replace(/\/$/, '')}/pipeline`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(commands),
        signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error(`Redis answered ${res.status}`);
    return (await res.json()).map((r) => {
        if (r.error) throw new Error(`Redis: ${r.error}`);
        return r.result;
    });
};

export const redis = async (...command) => (await pipeline([command]))[0];

/** HGETALL comes back as a flat [field, value, ...] array. */
export const toObject = (flat) => {
    const out = {};
    for (let i = 0; i < (flat?.length || 0); i += 2) out[flat[i]] = flat[i + 1];
    return out;
};

export const parse = (json, fallback = null) => {
    try { return json ? JSON.parse(json) : fallback; } catch { return fallback; }
};
