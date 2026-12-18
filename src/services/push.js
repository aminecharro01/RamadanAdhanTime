// Push subscription of this device, so alerts arrive while the app is closed.
import { isIOS, isStandalone } from './install';

const SYNC_KEY = 'adhanTime_pushSync_v1';
const RESYNC_MS = 3 * 3600000; // also restores a device the server dropped by mistake

let configPromise = null;

/** { pushKey, announcement } from the server, or null (offline, or no server in local dev). */
export const getAppConfig = () => {
    configPromise ??= fetch('/api/config')
        .then(res => (res.ok ? res.json() : null))
        .catch(() => null);
    return configPromise;
};

const toBytes = (base64url) => {
    const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(base64url.length / 4) * 4, '=');
    return Uint8Array.from(atob(base64), c => c.charCodeAt(0));
};

const sameKey = (buffer, bytes) => {
    if (!buffer) return false;
    const current = new Uint8Array(buffer);
    return current.length === bytes.length && current.every((b, i) => b === bytes[i]);
};

const request = (method, body) =>
    fetch('/api/subscribe', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

const readSync = () => {
    try { return JSON.parse(localStorage.getItem(SYNC_KEY)) || {}; } catch { return {}; }
};
const writeSync = (value) => {
    try {
        if (value) localStorage.setItem(SYNC_KEY, JSON.stringify(value));
        else localStorage.removeItem(SYNC_KEY);
    } catch { /* private mode */ }
};

const platform = () => (isIOS ? 'ios' : /Android/i.test(navigator.userAgent) ? 'android' : 'desktop');

const getRegistration = async () => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
    if (!await navigator.serviceWorker.getRegistration()) return null; // none in local dev
    return navigator.serviceWorker.ready;
};

/**
 * "c:<id>" for a Habous city, otherwise the position rounded to about 10 km:
 * precise enough for prayer times without sending where the user really is.
 */
export const placeKey = (habousCityId, { lat, lng }) => {
    if (habousCityId) return `c:${habousCityId}`;
    if (lat == null || lng == null || lat === '' || lng === '') return null;
    const round = (n) => (Math.round(Number(n) * 10) / 10 || 0).toFixed(1);
    return `g:${round(lat)},${round(lng)}`;
};

/** Subscribes this device and sends its choices when they changed. Resolves to true when alerts are active. */
export const enablePush = async (choices) => {
    const registration = await getRegistration();
    const pushKey = registration && (await getAppConfig())?.pushKey;
    if (!pushKey) return false;

    const key = toBytes(pushKey);
    let subscription = await registration.pushManager.getSubscription();
    if (subscription && !sameKey(subscription.options.applicationServerKey, key)) {
        await subscription.unsubscribe();
        subscription = null;
    }
    subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });

    const body = { subscription: subscription.toJSON(), ...choices, platform: platform(), installed: isStandalone() };
    const signature = JSON.stringify(body);
    const last = readSync();
    if (last.signature === signature && Date.now() - last.at < RESYNC_MS) return true;

    const res = await request('POST', body);
    if (!res.ok) throw new Error(`Subscription refused (${res.status})`);
    writeSync({ signature, at: Date.now() });
    return true;
};

/** Forgets this device, on the server first. */
export const disablePush = async () => {
    const registration = await getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    writeSync(null);
    if (!subscription) return;
    await request('DELETE', { endpoint: subscription.endpoint }).catch(() => { /* the dead subscription is cleaned up later */ });
    await subscription.unsubscribe();
};
