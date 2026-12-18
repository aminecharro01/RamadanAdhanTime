export const Panel = ({ title, children, className = '' }) => (
    <section className={`rounded-xl border border-slate-800 bg-slate-900 p-5 ${className}`}>
        <h2 className="mb-4 text-base font-semibold text-white">{title}</h2>
        {children}
    </section>
);

export const Field = ({ label, hint, children }) => (
    <label className="block">
        <span className="mb-1 block text-sm text-slate-300">{label}</span>
        {children}
        {hint && <span className="mt-1 block text-xs text-slate-400">{hint}</span>}
    </label>
);

/** Result of an action: { ok: boolean, text: string } */
export const Notice = ({ value }) => value && (
    <p role="status" className={`text-sm ${value.ok ? 'text-emerald-300' : 'text-red-300'}`}>{value.text}</p>
);
