import { createHash, timingSafeEqual } from 'node:crypto';

export const json = (data, status = 200, headers = {}) =>
    new Response(JSON.stringify(data), {
        status,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
    });

export const sha256 = (text) => createHash('sha256').update(text).digest('hex');

/** Constant-time comparison (hashing first makes the lengths equal). */
export const safeEqual = (a, b) =>
    timingSafeEqual(createHash('sha256').update(String(a)).digest(), createHash('sha256').update(String(b)).digest());

export const clientIp = (request) =>
    request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown';

/** Parses a small JSON body; null when missing, too large or malformed. */
export const readJson = async (request, maxLength = 8000) => {
    if (!request.headers.get('content-type')?.includes('application/json')) return null;
    const text = await request.text();
    if (text.length > maxLength) return null;
    try {
        const body = JSON.parse(text);
        return body && typeof body === 'object' ? body : null;
    } catch {
        return null;
    }
};
