const read = async (res) => {
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        const error = new Error(data.error || `The server answered ${res.status}.`);
        error.status = res.status;
        throw error;
    }
    return data;
};

export const loadOverview = async () => read(await fetch('/api/admin', { cache: 'no-store' }));

export const runAction = async (action, data = {}) => read(await fetch('/api/admin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...data, action }),
}));

/** Push address of this browser, when the app is subscribed here. */
export const thisDevice = async () => {
    const registration = await navigator.serviceWorker?.getRegistration('/');
    return (await registration?.pushManager?.getSubscription())?.endpoint || null;
};
