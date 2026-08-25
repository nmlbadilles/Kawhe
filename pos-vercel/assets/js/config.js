/* Store settings — these are public/client-side (no secrets here).
   Admin credentials live server-side as Vercel environment variables
   (see api/_lib/auth.js and the README). */

const STORE_NAME = 'My Store POS';
const CURRENCY_SYMBOL = '₱';
const TAX_RATE = 0.00; // e.g. 0.12 for 12%
