import * as webpush from 'web-push';
import { addStats, removeSubscribers } from './store.js';

const CONCURRENCY = 80;
// Google can answer "gone" for the first seconds of a new subscription that then works,
// so a device that checked in recently is kept.
const GONE_GRACE_MS = 3600000;

// Only real push services: the server must never be made to call an arbitrary address.
const PUSH_HOSTS = [
    /^fcm\.googleapis\.com$/,
    /^jmt17\.google\.com$/,
    /\.push\.services\.mozilla\.com$/,
    /\.push\.apple\.com$/,
    /\.notify\.windows\.com$/,
];

export const isPushEndpoint = (endpoint) => {
    try {
        const url = new URL(endpoint);
        return url.protocol === 'https:' && !url.port && !url.username && PUSH_HOSTS.some(h => h.test(url.hostname));
    } catch {
        return false;
    }
};

export const pushConfigured = () => Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);

const vapidDetails = () => ({
    subject: process.env.VAPID_SUBJECT || `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`,
    publicKey: process.env.VAPID_PUBLIC_KEY,
    privateKey: process.env.VAPID_PRIVATE_KEY,
});

/**
 * Sends jobs [{ subscriber, payload, ttl }] and deletes subscriptions the push service reports as gone.
 * @returns {Promise<{ sent: number, failed: number, removed: number }>}
 */
export const sendAll = async (jobs, kind) => {
    const result = { sent: 0, failed: 0, removed: 0 };
    const gone = new Map();
    const details = vapidDetails();
    let next = 0;

    const worker = async () => {
        while (next < jobs.length) {
            const { subscriber, payload, ttl } = jobs[next++];
            try {
                await webpush.sendNotification(subscriber.sub, JSON.stringify(payload), {
                    vapidDetails: details, TTL: ttl, urgency: 'high', timeout: 10000,
                });
                result.sent++;
            } catch (error) {
                const isGone = error.statusCode === 404 || error.statusCode === 410;
                if (isGone && !(Date.now() - subscriber.seen < GONE_GRACE_MS)) {
                    gone.set(subscriber.id, subscriber);
                } else {
                    result.failed++;
                    console.error('push failed', error.statusCode || error.message);
                }
            }
        }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, jobs.length) }, worker));

    result.removed = gone.size;
    await removeSubscribers([...gone.values()]);
    await addStats({ [kind]: result.sent, failed: result.failed, removed: result.removed });
    return result;
};
