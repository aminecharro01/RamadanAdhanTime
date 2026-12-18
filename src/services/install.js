// Installing the app (PWA) from a normal browser tab.
//
// Chromium browsers hand us a `beforeinstallprompt` event that opens the native dialog.
// iOS has no such event: there the user has to go through the Share menu.

const SNOOZE_KEY = 'adhanTime_installSnooze_v1';
const SNOOZE_MS = 14 * 86400000;

const ua = navigator.userAgent;
export const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// Browsers inside other apps cannot add to the home screen
const isInAppBrowser = /Instagram|FBAN|FBAV|Line\/|TikTok|musical_ly|Snapchat/i.test(ua);

export const isStandalone = () =>
    navigator.standalone === true ||
    ['standalone', 'fullscreen', 'minimal-ui'].some(m => window.matchMedia(`(display-mode: ${m})`).matches);

const isSnoozed = () => {
    try { return Date.now() - Number(localStorage.getItem(SNOOZE_KEY) || 0) < SNOOZE_MS; } catch { return false; }
};

let promptEvent = null;
let installed = false;
let snoozed = isSnoozed();
const listeners = new Set();
const emit = () => listeners.forEach(l => l());

// Registered at load time: the event can fire before React has rendered
window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    promptEvent = e;
    emit();
});
window.addEventListener('appinstalled', () => {
    installed = true;
    promptEvent = null;
    emit();
});

export const subscribeInstall = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};

/** 'prompt' (native dialog), 'ios' (manual steps) or null when there is nothing to offer. */
export const getInstallMode = () => {
    if (installed || isStandalone()) return null;
    if (promptEvent) return 'prompt';
    return isIOS && !isInAppBrowser ? 'ios' : null;
};

export const getInstallSnoozed = () => snoozed;

export const snoozeInstall = () => {
    snoozed = true;
    try { localStorage.setItem(SNOOZE_KEY, String(Date.now())); } catch { /* private mode */ }
    emit();
};

export const promptInstall = async () => {
    const event = promptEvent;
    if (!event) return;
    promptEvent = null; // each event can only be used once
    await event.prompt();
    const { outcome } = await event.userChoice;
    if (outcome === 'dismissed') snoozeInstall();
    else emit();
};
