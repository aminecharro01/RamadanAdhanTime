import { useSyncExternalStore } from 'react';
import { Download, Share, X } from 'lucide-react';
import { getInstallMode, getInstallSnoozed, promptInstall, snoozeInstall, subscribeInstall } from '../services/install';

/**
 * Suggests installing the app when it runs in a browser tab.
 * `permanent` (Settings) ignores "not now" and has no close button.
 */
const InstallPrompt = ({ t, permanent = false }) => {
    const mode = useSyncExternalStore(subscribeInstall, getInstallMode);
    const snoozed = useSyncExternalStore(subscribeInstall, getInstallSnoozed);

    if (!mode || (snoozed && !permanent)) return null;

    return (
        <div className={`flex items-center gap-3 rounded-2xl border border-white/15 p-3 text-white ${permanent ? 'bg-white/5' : 'bg-slate-900/80 mt-3 mb-4'}`}>
            <img src="/logo.png?v=2" alt="" width="40" height="40" className="rounded-xl shrink-0" />
            <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold">{t.installTitle}</p>
                <p className="text-xs text-white/70">
                    {mode === 'ios'
                        ? <><Share size={13} className="inline align-text-bottom me-1" />{t.installIosSteps}</>
                        : t.installBody}
                </p>
            </div>
            {mode === 'prompt' && (
                <button
                    onClick={promptInstall}
                    className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-semibold"
                >
                    <Download size={16} />{t.installNow}
                </button>
            )}
            {!permanent && (
                <button onClick={snoozeInstall} className="shrink-0 p-2 rounded-full text-white/60 hover:bg-white/10" aria-label={t.updateLater}>
                    <X size={18} />
                </button>
            )}
        </div>
    );
};

export default InstallPrompt;
