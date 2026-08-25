# POS System — Vercel Edition (shared database via Vercel Blob)

This version stores its database **server-side in Vercel Blob storage**, shared by every device that opens the site — instead of the earlier version, which kept everything in each browser's IndexedDB (which is why data looked like it "disappeared": it never left the one browser/device it was entered on).

## What changed

- **Database**: a single JSON file (`pos-data.json`) lives in your Vercel Blob store and is the one shared source of truth for items, sales, and materials. All reads/writes go through small serverless functions in `/api`.
- **Receipt photos & the GCash QR image** are uploaded as individual files to Blob storage and referenced by URL — they're no longer embedded as giant base64 strings.
- **Concurrency safety**: writes use Blob's ETag-based conditional writes (optimistic concurrency). If two devices try to save at the exact same moment, the second one automatically retries against the freshest copy instead of silently overwriting the first — this matters most for checkout and material stock deductions.
- Everything else (POS terminal, Admin, Materials, Reports, Cash/QR checkout, Void) works the same as before from the user's point of view.

## Setup: the Blob token

`api/_lib/blobDb.js` already has your `BLOB_READ_WRITE_TOKEN` hardcoded as a fallback (the same approach used for the admin login credentials, since you mentioned you can't set custom environment variables in the Vercel dashboard):

```js
const TOKEN = process.env.BLOB_READ_WRITE_TOKEN || 'vercel_blob_rw_...';
```

If you ever *are* able to set env vars (or connect the Blob store to the project from Vercel's **Storage** tab, which auto-injects `BLOB_READ_WRITE_TOKEN` for you), that takes priority automatically — no code change needed either way.

**Security note:** this token was shared in a chat conversation, which should be treated as "this secret may be compromised." If you can get into Environment Variables later, rotate/regenerate the token from the Blob store's dashboard and update it there instead of leaving the hardcoded value in source control long-term.

## Modules

- **`index.html`** — POS terminal (public). Tap items into a cart, then Checkout (Cash or QR/GCash).
- **`admin.html`** — item/pricing management (protected). Each item can have an optional **recipe** (materials + quantity used per unit sold). Also has a **Payment Settings** panel to upload your real GCash merchant QR code.
- **`materials.html`** — materials/ingredients stock control (protected). Add materials, set a low-stock alert threshold, adjust stock.
- **`pricing.html`** — food cost / pricing calculator (protected). For any item with a recipe, shows the raw ingredient cost, and lets you set a target food-cost % (computes a suggested price) or type a price directly (computes the resulting food-cost %) — the two stay in sync live. "Apply Price" writes it straight to the item's price on the POS terminal.
- **`reports.html`** — sales reporting + end of day + **Void** (protected). Shows payment method per sale, a "View Receipt" link for QR sales, a Low Stock Materials panel, and lets you void a transaction (restores its materials, excludes it from revenue totals).

## Checkout flow (unchanged behavior, different plumbing)

1. Cashier taps items into the cart, then **Checkout**.
2. **Payment Method**: Cash or QR/GCash.
   - **Cash** → enter tendered amount, see change, Confirm. `POST /api/checkout` creates the sale and deducts recipe materials in one atomic request.
   - **QR/GCash** → shows the store's uploaded GCash QR (or a generic placeholder reference QR if none uploaded) with the amount due. After "OK, I've Paid," the cashier must take/upload a photo of the receipt. The photo uploads to Blob storage first (`POST /api/upload-receipt`), then the sale is created with that photo's URL attached (`POST /api/checkout`).
3. Either way, the sale + material stock deduction happen together as one request — not as two separate steps — so there's no window where a sale exists without its materials being deducted (or vice versa).

> Reminder on the QR itself: there's no way to generate a QR that GCash's app will recognize as "pay this exact amount to this account" — that payload format is proprietary to GCash's merchant API. Upload a screenshot of your real GCash "Show QR to Pay" code in **Admin → Payment Settings**; that's the actual scannable code, shown alongside the amount due. Without an uploaded QR, a generic text/reference QR is shown instead — it is *not* payable.

## Materials / Recipe control (unchanged behavior)

1. **Materials** → add each raw material/ingredient (name, unit, stock, low-stock threshold, optional cost per unit).
2. **Admin** → edit an item → under "Recipe," add materials + quantity used per unit sold.
3. Every sale automatically deducts the linked materials' stock (atomically, server-side). **Void** a sale to give that stock back.
4. **Reports** shows a Low Stock Materials panel.

## Pricing / Food Cost

1. Make sure each material has a **Cost per Unit** filled in (Materials page) and each item has a **Recipe** (Admin page) — without both, there's nothing to calculate.
2. Go to **Pricing**. Every item with a recipe shows its computed **Food Cost** (sum of `recipe qty × material cost`).
3. Two ways to work with it, kept in sync:
   - Edit **Target Food Cost %** → the **Suggested Price** field recalculates (`Suggested Price = Food Cost ÷ Target%`).
   - Edit the **price** field directly → the **Target Food Cost %** and **Margin** recalculate to match (`Resulting % = Food Cost ÷ Price`).
4. **Apply Price** writes that price straight to the item (same field the POS terminal reads), and remembers the target % you used for next time.
5. Set a **Default Target Food Cost %** at the top of the page for items that haven't been customized yet (a common restaurant target is 28–35%).

If an item shows "INCOMPLETE COST," one or more of its recipe materials is missing a Cost per Unit — the food cost shown is a floor, not the real number, until that's filled in on the Materials page.

## Customer Ordering + Order Management

- **`order.html`** — standalone customer menu page, deliberately has **no links to any other page** (safe to hand out as a QR code/kiosk link — customers can't navigate into Admin or the POS terminal from it). Browse the menu, add to cart, optionally leave a name/note, and place the order (no payment collected here — this is a "send my order to the kitchen" flow, separate from the POS terminal's cash register).
- On submit, they get a short **Order Code** (e.g. `AB12CD`) and land on **`order-status.html?code=AB12CD`**, which shows a live status stepper (Pending → Preparing → Ready → Completed) and auto-refreshes every ~6 seconds. It links back to `order.html` only.
- **`order-management.html`** (new protected page, in the nav as "Orders") — staff see incoming orders as cards, filterable (Active / Completed / Cancelled / All), with a button to advance each one to its next status, or cancel it. Auto-refreshes every 15 seconds.
- Orders are a **separate data store from Sales** — placing an order deducts recipe materials (same as a POS checkout) but does not create a Sales/Reports entry, since no payment was taken through this flow. If you want completed orders to also show up in Sales reporting, that's a reasonable next step but wasn't built in yet — let me know if you want that.



1. Push this folder to a GitHub/GitLab/Bitbucket repo (or `vercel` CLI from inside this folder).
2. Import the repo in the Vercel dashboard → **New Project**. Vercel runs `npm install` automatically (it needs to install `@vercel/blob`, declared in `package.json`) and auto-detects the static files + `/api` functions — no build config needed.
3. If you *can* set environment variables, set: `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_SECRET` (for login), and `BLOB_READ_WRITE_TOKEN` (for the database) — see the earlier POS README section on hardcoding these directly in `api/login.js` / `api/_lib/auth.js` / `api/_lib/blobDb.js` if you can't.
4. Deploy, then visit `/index.html` (POS), `/admin.html`, `/materials.html`, `/reports.html`.
5. **Sanity check**: visit `https://your-project.vercel.app/api/state` directly in the browser. You should see `{"items":[],"sales":[],"materials":[],"settings":[],"nextIds":{...}}` (empty on first run — that's correct, it means the connection to Blob storage is working). If you see an error instead, double-check the token in `api/_lib/blobDb.js`.

## Local testing

```bash
npm install
npm install -g vercel   # one-time
vercel dev
```
Camera capture on mobile requires a secure (HTTPS) context, so test that specific button against a real deployed URL rather than local dev; the file-upload fallback works everywhere.

## Store settings

Edit `assets/js/config.js` for `STORE_NAME`, `CURRENCY_SYMBOL`, `TAX_RATE` (public/client-side, no secrets here). GCash display name/number/QR image are edited in-app via **Admin → Payment Settings** and now stored server-side (shared across devices, not per-browser).

## End of Day workflow (unchanged)

On **Reports**: filter by date (or "Today Only") → **Export Filtered Sales (CSV)** anytime → **Close Day** exports a CSV of today's open sales + a full JSON backup, then marks today's sales "closed." Voided sales are excluded from the revenue export but still get marked closed so they stop showing as "open."

## Backing up / restoring

Since the database now lives in Vercel Blob (shared, not per-browser), backups are more of a "just in case" safety net than a way to move data between devices:
- **Admin → Export/Import Items (JSON)** — back up or bulk-load the catalog (including recipes).
- **Materials → Export Materials (JSON)** — back up the materials list.
- **Reports → Export Full Database (JSON Backup)** — back up items + sales + materials + settings.
- Restoring a full backup (destructive — replaces everything) can be done by POSTing the exported JSON to `/api/restore-backup` while logged in; there's no dedicated UI button for this yet, since it's meant as a rare "disaster recovery" action rather than routine use.

## Known limitations

- **~2 second staleness window**: each page caches the last server response for 2 seconds to avoid redundant requests during a burst of reads. In practice this means a change made on Device A might take up to ~2 seconds to show up on Device B's *already-open* page (a fresh page load always fetches current data immediately).
- **First-ever write race**: on the very first request this app ever makes (before `pos-data.json` exists), two truly simultaneous first-time writes could rarely clobber each other. This is a one-time edge case, not an ongoing risk once the file exists.
- **Photo uploads are capped in practice by request size**: images are automatically resized/compressed client-side (max ~1280px, JPEG) before upload specifically to stay well under Vercel's ~4.5MB request body limit — you shouldn't need to think about this, but it's why receipt/QR photos get slightly compressed.

## File structure

```
pos-system/
├── index.html                  # POS terminal (public) — cart + Cash/QR checkout
├── login.html                  # Admin login form
├── admin.html                  # Item/pricing + recipe + payment settings (protected)
├── materials.html              # Materials/ingredient stock control (protected)
├── pricing.html                 # Food cost / pricing calculator (protected)
├── reports.html                # Sales reporting + end of day + void (protected)
├── package.json                # declares the @vercel/blob dependency
├── api/
│   ├── login.js                 # POST — verify credentials, set signed cookie
│   ├── logout.js                # POST — clear cookie
│   ├── check.js                 # GET — verify cookie, used by protected pages
│   ├── state.js                 # GET — returns the full shared database (public)
│   ├── mutate.js                 # POST — generic protected CRUD (items/materials/settings/sales admin edits)
│   ├── checkout.js                # POST — public: atomically creates a sale + deducts materials
│   ├── void-sale.js               # POST — protected: atomically voids a sale + restores materials
│   ├── upload-receipt.js           # POST — public: uploads a QR/GCash receipt photo to Blob
│   ├── upload-qr.js                # POST — protected: uploads the merchant QR image to Blob
│   ├── restore-backup.js            # POST — protected: replaces the whole database from a JSON backup
│   └── _lib/
│       ├── auth.js                  # HMAC signed-cookie helpers (login sessions)
│       └── blobDb.js                # Reads/writes pos-data.json in Blob storage, with retry-on-conflict
└── assets/
    ├── css/style.css
    └── js/
        ├── config.js             # STORE_NAME, CURRENCY_SYMBOL, TAX_RATE
        ├── db.js                 # client data layer — talks to /api instead of IndexedDB now
        ├── pos.js                # POS terminal logic + Cash/QR checkout flow
        ├── admin.js              # item CRUD + recipe builder + payment settings
        ├── materials.js          # materials CRUD + stock adjustment
        ├── pricing.js             # food cost calculations + suggested pricing
        └── reports.js            # reporting + CSV/JSON export + low stock panel + void
```

## Security note

The admin session still uses a simple signed-cookie (HMAC + expiry) — reasonable for a small internal tool, not a full-blown auth system (no rate limiting, no multiple accounts, no audit log). The public endpoints (`/api/checkout`, `/api/upload-receipt`) are intentionally open, matching the reality that the physical POS terminal itself has no login screen — anyone with register access can ring up sales, same as any real cash register. The `/api/mutate`, `/api/void-sale`, `/api/upload-qr`, and `/api/restore-backup` endpoints all require the admin cookie server-side (not just a client-side page gate), so item/pricing/material edits, voids, and backups are protected even if someone bypasses the UI.
