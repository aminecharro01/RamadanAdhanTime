import { useEffect, useState } from 'react';
import { Megaphone, X } from 'lucide-react';
import { getAppConfig } from '../services/push';

const SEEN_KEY = 'adhanTime_announcement_v1';

/** Message published from the dashboard; stays hidden once closed, until a new one is published. */
const Announcement = ({ language, t }) => {
    const [item, setItem] = useState(null);

    useEffect(() => {
        let cancelled = false;
        getAppConfig().then((config) => {
            let seen = null;
            try { seen = localStorage.getItem(SEEN_KEY); } catch { /* private mode */ }
            if (!cancelled && config?.announcement && config.announcement.id !== seen) setItem(config.announcement);
        });
        return () => { cancelled = true; };
    }, []);

    if (!item) return null;

    const close = () => {
        try { localStorage.setItem(SEEN_KEY, item.id); } catch { /* private mode */ }
        setItem(null);
    };

    return (
        <div className="flex items-start gap-3 rounded-2xl bg-slate-900/80 border border-amber-300/30 mt-3 mb-4 p-3 text-white">
            <Megaphone size={18} className="text-amber-300 shrink-0 mt-0.5" />
            <p className="flex-1 min-w-0 text-sm whitespace-pre-line break-words" dir="auto">
                {(language === 'ar' ? item.ar || item.en : item.en || item.ar)}
                {item.url && <> <a href={item.url} className="text-amber-200 underline underline-offset-2">{t.openLink}</a></>}
            </p>
            <button onClick={close} className="shrink-0 p-1 rounded-full text-white/60 hover:bg-white/10" aria-label={t.close}>
                <X size={18} />
            </button>
        </div>
    );
};

export default Announcement;
