import { useEffect, useRef, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { markSent, showNotification } from '../services/notifications';

const CHECK_EVERY_MS = 30 * 60 * 1000;
const MIN_GAP_MS = 60 * 1000;

/**
 * Looks for a new deployed version while the app is open, then shows a banner
 * and (if notifications are enabled) a system notification.
 */
const UpdatePrompt = ({ t, notify }) => {
    const [registration, setRegistration] = useState(null);
    const [updating, setUpdating] = useState(false);
    const lastCheck = useRef(0);

    const { needRefresh: [needRefresh, setNeedRefresh], updateServiceWorker } = useRegisterSW({
        onRegisteredSW: (_url, reg) => setRegistration(reg ?? null),
    });

    // Phones keep an installed app alive for days, so also check each time it is reopened
    useEffect(() => {
        if (!registration) return;
        lastCheck.current = Date.now(); // registering has just checked
        const check = () => {
            if (document.visibilityState !== 'visible' && Date.now() - lastCheck.current < CHECK_EVERY_MS) return;
            if (!navigator.onLine || Date.now() - lastCheck.current < MIN_GAP_MS) return;
            lastCheck.current = Date.now();
            registration.update().catch(() => { /* offline: the next check will retry */ });
        };
        const timer = setInterval(check, CHECK_EVERY_MS);
        document.addEventListener('visibilitychange', check);
        return () => {
            clearInterval(timer);
            document.removeEventListener('visibilitychange', check);
        };
    }, [registration]);

    useEffect(() => {
        if (!needRefresh || !notify) return;
        if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
        // Keyed by the running build, so reopening the app does not repeat the alert
        if (markSent(`update-from-${__BUILD_ID__}`)) showNotification(t.updateTitle, t.updateBody, 'app-update');
    }, [needRefresh, notify, t]);

    const update = () => {
        setUpdating(true);
        navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), { once: true });
        updateServiceWorker();
    };

    if (!needRefresh) return null;

    return (
        <div role="status" className="fixed top-20 inset-x-3 z-[45] mx-auto max-w-md flex items-center gap-3 rounded-2xl bg-slate-900/95 border border-white/15 shadow-2xl p-3 text-white">
            <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold">{t.updateTitle}</p>
                <p className="text-xs text-white/60">{t.updateBody}</p>
            </div>
            <button
                onClick={update}
                disabled={updating}
                className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-70 text-sm font-semibold"
            >
                <RefreshCw size={16} className={updating ? 'animate-spin' : ''} />
                {t.updateNow}
            </button>
            <button onClick={() => setNeedRefresh(false)} className="shrink-0 p-2 rounded-full text-white/60 hover:bg-white/10" aria-label={t.updateLater}>
                <X size={18} />
            </button>
        </div>
    );
};

export default UpdatePrompt;
