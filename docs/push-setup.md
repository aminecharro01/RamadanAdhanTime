# Push notifications and dashboard

The site sends prayer alerts and news even when the app is closed. The dashboard is at `/admin`.

## One-time setup

1. **Database.** In Vercel, open the project, then **Storage > Create Database > Upstash for Redis** (free plan) and connect it to the project. Vercel adds `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
2. **Secrets.** Run `npm run push:keys` and add the four lines it prints in **Settings > Environment Variables** (Production). Keep a copy of `ADMIN_PASSWORD`: it opens the dashboard. Replace it if you like, with 12 characters or more.
3. **Redeploy**, because new variables only apply to new deployments.
4. **Scheduler.** Vercel's free plan runs scheduled jobs only once a day, so use a free service such as cron-job.org:
   - URL: `https://<your site>/api/tick`
   - Every minute, method GET
   - Header `Authorization` with the value `Bearer <CRON_SECRET>`
5. Open `/admin` and sign in. The page says what is still missing.

Do not change the VAPID keys later: every device would have to open the app again before it can receive alerts.

## How it works

| File | Role |
| --- | --- |
| `api/subscribe.js` | Saves or removes a device |
| `api/tick.js` | Sends what came due since the last call |
| `api/admin.js` | Dashboard API |
| `api/config.js` | Public push key and home page announcement |
| `public/sw-notifications.js` | Shows the notification on the device |

Prayer times come from the Ministry of Habous file, with Aladhan as the fallback. The UTC offset comes from the same sources, because Morocco's clock changes by decree and server timezone tables can be out of date.

For each device the server keeps its push address, language, city (or a position rounded to about 10 km), alert choices and the date it last opened the app.
