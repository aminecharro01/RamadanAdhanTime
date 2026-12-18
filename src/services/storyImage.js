// Renders a 1080x1920 (9:16) story image for a dua or a verse, ready for Instagram/WhatsApp stories.
// Layout: the text sits inside a tall arch that echoes the one in the logo. Everything stays clear of
// the top and bottom areas that story apps cover with their own interface.

const W = 1080;
const H = 1920;
const CX = W / 2;
const ARCH = { left: 110, right: 970, top: 250, shoulder: 640, bottom: 1600, radius: 36 };
const TEXT_WIDTH = 690;

const SANS = "'IBM Plex Sans Arabic', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const SANS_URL = 'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500&display=swap';
const AMIRI = "'Amiri', serif";

export const STORY_THEMES = {
    night: { bg: '#0d152a', panel: '#131e39', line: '#c9a452', text: '#fbf7ec', soft: '#b4bccd', accent: '#e0c173' },
    emerald: { bg: '#08261f', panel: '#0d332a', line: '#c9a452', text: '#fbf7ec', soft: '#adc4ba', accent: '#e0c173' },
    ivory: { bg: '#ece5d6', panel: '#f9f5eb', line: '#a27c30', text: '#16203a', soft: '#5b6172', accent: '#84621f', tintMark: true },
};

// ---- Assets -------------------------------------------------------------------------------

let sansReady = null;
const loadSans = () => {
    if (!sansReady) {
        sansReady = new Promise((resolve) => {
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = SANS_URL;
            link.onload = resolve;
            link.onerror = () => { sansReady = null; resolve(); };
            document.head.appendChild(link);
        });
    }
    return sansReady;
};

let markReady = null;
const loadMark = () => {
    if (!markReady) {
        markReady = new Promise((resolve) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => { markReady = null; resolve(null); };
            img.src = '/logo-mark.png';
        });
    }
    return markReady;
};

/** Canvas does not wait for web fonts, so load them first (but never block for long when offline). */
const loadFonts = async (arabicFont, arabic, latin) => {
    const load = async () => {
        await loadSans();
        await Promise.all([
            document.fonts.load(`400 40px ${arabicFont}`, arabic),
            document.fonts.load(`400 40px ${AMIRI}`, arabic),
            document.fonts.load(`400 40px ${SANS}`, latin),
            document.fonts.load(`500 40px ${SANS}`, latin),
        ]);
    };
    await Promise.race([load().catch(() => { }), new Promise(r => setTimeout(r, 4000))]);
};

// ---- Text ---------------------------------------------------------------------------------

/** Words of a text; Quranic pause marks stay attached to the word before them. */
const toWords = (text) => String(text).trim().replace(/\s+(?=[\u06D6-\u06ED])/g, '\u00A0').split(/[ \n\t]+/).filter(Boolean);

const wrap = (ctx, words, maxWidth) => {
    const lines = [];
    let line = '';
    for (const word of words) {
        const test = line ? `${line} ${word}` : word;
        if (line && ctx.measureText(test).width > maxWidth) {
            lines.push(line);
            line = word;
        } else {
            line = test;
        }
    }
    if (line) lines.push(line);
    return lines;
};

/** Wraps into the same number of lines but with even lengths, so no word is left alone at the end. */
const wrapBalanced = (ctx, text, maxWidth) => {
    const words = toWords(text);
    const count = wrap(ctx, words, maxWidth).length;
    let low = maxWidth / 2;
    let high = maxWidth;
    while (high - low > 4) {
        const mid = (low + high) / 2;
        if (wrap(ctx, words, mid).length > count) low = mid;
        else high = mid;
    }
    return wrap(ctx, words, high);
};

/** Largest Arabic size whose text, with its much smaller translation, fits the height. */
const layoutText = (ctx, { arabic, translation, arabicFont, maxHeight }) => {
    for (let size = 58; ; size -= 2) {
        const small = Math.max(16, Math.round(size * 0.46));
        ctx.direction = 'rtl';
        ctx.font = `400 ${size}px ${arabicFont}`;
        const ar = { size, step: size * 1.9, lines: wrapBalanced(ctx, arabic, TEXT_WIDTH) };
        let en = null;
        if (translation) {
            ctx.direction = 'ltr';
            ctx.font = `400 ${small}px ${SANS}`;
            en = { size: small, step: small * 1.55, lines: wrapBalanced(ctx, translation, TEXT_WIDTH - 50) };
        }
        const height = ar.lines.length * ar.step + (en ? 84 + en.lines.length * en.step : 0);
        if (height <= maxHeight || size <= 18) return { ar, en, height };
    }
};

// ---- Drawing ------------------------------------------------------------------------------

const archPath = (ctx, inset = 0) => {
    const l = ARCH.left + inset;
    const r = ARCH.right - inset;
    const top = ARCH.top + inset * 1.5;
    const b = ARCH.bottom - inset;
    const s = ARCH.shoulder;
    const rad = Math.max(8, ARCH.radius - inset);
    ctx.beginPath();
    ctx.moveTo(l, s);
    ctx.bezierCurveTo(l, s - 190, CX - 90, top + 130, CX, top);
    ctx.bezierCurveTo(CX + 90, top + 130, r, s - 190, r, s);
    ctx.arcTo(r, b, CX, b, rad);
    ctx.arcTo(l, b, l, s, rad);
    ctx.closePath();
};

const drawMark = (ctx, mark, y, width, color) => {
    if (!mark) return;
    const height = (width * mark.height) / mark.width;
    let image = mark;
    if (color) {
        image = document.createElement('canvas');
        image.width = mark.width;
        image.height = mark.height;
        const c = image.getContext('2d');
        c.drawImage(mark, 0, 0);
        c.globalCompositeOperation = 'source-in';
        c.fillStyle = color;
        c.fillRect(0, 0, image.width, image.height);
    }
    ctx.drawImage(image, CX - width / 2, y, width, height);
};

const isArabic = (s) => /[\u0600-\u06FF]/.test(s);

const drawLine = (ctx, text, y, { font, color }) => {
    ctx.direction = isArabic(text) ? 'rtl' : 'ltr';
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.fillText(text, CX, y);
};

/**
 * @param {object} o
 * @param {string} o.arabic        main Arabic text
 * @param {string} [o.translation] English translation, drawn much smaller under the Arabic
 * @param {string} o.source        e.g. "Quran 2:201" / "Muslim"
 * @param {string} o.kicker        small title, e.g. "Dua of the day"
 * @param {string} [o.arabicFont]  CSS font family for the Arabic text
 * @param {string} [o.brand]       app name shown under the arch
 * @param {string} [o.site]        site address shown under the app name
 * @param {'night'|'emerald'|'ivory'} [o.theme]
 * @returns {Promise<Blob>} PNG image
 */
export const createStoryImage = async ({ arabic, translation, source, kicker, arabicFont = AMIRI, brand = '', site = '', theme = 'night' }) => {
    const colors = STORY_THEMES[theme] || STORY_THEMES.night;
    const [mark] = await Promise.all([
        loadMark(),
        loadFonts(arabicFont, `${arabic}${source}`, `${translation || ''}${kicker}${brand}${site}${source}`),
    ]);

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = colors.bg;
    ctx.fillRect(0, 0, W, H);

    // Arch panel with a fine double outline
    archPath(ctx);
    ctx.fillStyle = colors.panel;
    ctx.fill();
    ctx.strokeStyle = colors.line;
    ctx.lineWidth = 3;
    ctx.stroke();
    archPath(ctx, 18);
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.globalAlpha = 1;

    drawMark(ctx, mark, 455, 170, colors.tintMark ? colors.accent : null);
    drawLine(ctx, kicker, 622, { font: `500 30px ${SANS}`, color: colors.accent });

    // Arabic + translation, centred between the title and the source
    const areaTop = 690;
    const areaBottom = 1470;
    const { ar, en, height } = layoutText(ctx, { arabic, translation, arabicFont, maxHeight: areaBottom - areaTop });
    let y = areaTop + (areaBottom - areaTop - height) / 2;

    for (const line of ar.lines) {
        drawLine(ctx, line, y + ar.step / 2, { font: `400 ${ar.size}px ${arabicFont}`, color: colors.text });
        y += ar.step;
    }
    if (en) {
        ctx.fillStyle = colors.line;
        ctx.fillRect(CX - 32, y + 38, 64, 2);
        y += 84;
        for (const line of en.lines) {
            drawLine(ctx, line, y + en.step / 2, { font: `400 ${en.size}px ${SANS}`, color: colors.soft });
            y += en.step;
        }
    }

    drawLine(ctx, source, 1525, { font: isArabic(source) ? `400 32px ${AMIRI}` : `500 26px ${SANS}`, color: colors.accent });

    if (brand) drawLine(ctx, brand, 1662, { font: `500 30px ${SANS}`, color: colors.text });
    if (site) drawLine(ctx, site, 1704, { font: `400 22px ${SANS}`, color: colors.soft });

    return new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png'));
};

// ---- Sharing ------------------------------------------------------------------------------

export const downloadBlob = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
};

/**
 * Shares the image with the native share sheet (Instagram, WhatsApp...) when supported,
 * otherwise downloads it. Returns 'shared' | 'downloaded' | 'cancelled'.
 */
export const shareOrDownload = async (blob, filename, title) => {
    const file = new File([blob], filename, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
        try {
            await navigator.share({ files: [file], title });
            return 'shared';
        } catch (e) {
            if (e?.name === 'AbortError') return 'cancelled';
        }
    }
    downloadBlob(blob, filename);
    return 'downloaded';
};
