import { useEffect, useState } from 'react';
import { disablePush, enablePush, placeKey } from '../services/push';

let queue = Promise.resolve(); // one change at a time, in order

/** Keeps the server's copy of this device's alert choices up to date. Returns true when alerts work with the app closed. */
export const usePush = ({ settings, language, coordinates, habousCityId }) => {
    const [active, setActive] = useState(false);
    const place = placeKey(habousCityId, coordinates);
    const allowed = typeof Notification !== 'undefined' && Notification.permission === 'granted';
    const on = settings.notificationsEnabled && allowed;
    const prayers = Object.keys(settings.notify).filter(p => settings.notify[p]).join();

    useEffect(() => {
        if (on && !place) return; // position not known yet
        let cancelled = false;
        // Short delay so several quick changes are sent once
        const timer = setTimeout(() => {
            queue = queue
                .then(() => (cancelled ? null : on
                    ? enablePush({
                        place, lang: language, prayers: prayers ? prayers.split(',') : [],
                        reminder: settings.reminderMinutes, h24: settings.use24h,
                    })
                    : disablePush().then(() => false)))
                .then(result => { if (!cancelled && result !== null) setActive(result); })
                .catch(() => { if (!cancelled) setActive(false); });
        }, 1000);
        return () => { cancelled = true; clearTimeout(timer); };
    }, [on, place, language, prayers, settings.reminderMinutes, settings.use24h]);

    return on && active;
};
