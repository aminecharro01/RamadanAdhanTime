// Prints the secret variables the notification server needs. Run: npm run push:keys
// Paste the output into Vercel (Settings > Environment Variables). Never commit it.
import { randomBytes } from 'node:crypto';
import * as webpush from 'web-push';

const { publicKey, privateKey } = webpush.generateVAPIDKeys();
console.log(`VAPID_PUBLIC_KEY=${publicKey}
VAPID_PRIVATE_KEY=${privateKey}
CRON_SECRET=${randomBytes(24).toString('hex')}
ADMIN_PASSWORD=${randomBytes(12).toString('base64url')}`);
