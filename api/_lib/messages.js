import { formatTime } from '../../src/utils/dateUtils.js';

const NAMES_AR = { Fajr: 'الفجر', Dhuhr: 'الظهر', Asr: 'العصر', Maghrib: 'المغرب', Isha: 'العشاء' };

/** Tags match the in-app notifications (useNotifications), so an open app does not show both. */
export const prayerPayload = ({ prayer, time, date, minutes }, place, { lang, h24 }) => {
    const ar = lang === 'ar';
    const name = ar ? NAMES_AR[prayer] : prayer;
    const city = ar ? place?.nameAr : place?.name;
    // Isolates keep "5:34 PM" left to right inside Arabic text
    const shown = `\u2066${formatTime(time, h24)}\u2069`;
    const title = minutes
        ? (ar ? `${name} بعد ${minutes} دقيقة` : `${name} in ${minutes} min`)
        : (ar ? `حان وقت صلاة ${name}` : `It's time for ${name}`);
    return {
        title,
        body: [name, shown, city].filter(Boolean).join(' · '),
        tag: minutes ? `reminder-${date}-${prayer}-${minutes}` : `prayer-${date}-${prayer}`,
        url: '/',
        lang: ar ? 'ar' : 'en',
    };
};
