# La Fragranza Billing

Perfume billing for La Fragranza: a web app on GitHub Pages with a Supabase database, a shop login and an admin login.

**Live app:** https://vormirtech-ai.github.io/laFragranza-billing/

## What each login can do

| | Shop login (cashier) | Admin login |
|---|---|---|
| New bill, WhatsApp / image share | ✓ (at the owner's price list) | ✓ |
| Bill history | view and re-share only | view, settle, edit, delete |
| Perfumes, prices, AI notes | – | ✓ (bulk "apply to all / brand / category") |
| Reports, settings, logins | – | ✓ |
| AI assistant (Gemini) | ✓ | ✓ |
| Live notification for every new bill | – | ✓ (sound + phone notification) |

The rules are enforced inside the database (Row Level Security + a trigger), not only in the screens:
the shop login cannot settle, edit or delete bills, cannot change perfumes or settings, and its bills
always use the owner's prices (unless the owner allows price changes in Settings). Bill numbers and totals
are calculated by the database.

### 1. Supabase (one time)
1. supabase.com → New project (region Mumbai).
2. SQL Editor → New query → paste all of `supabase/supabase-setup.sql` → **Run**.
   This creates the tables, security rules, live notifications and the 278 perfumes (prices start at 0).
3. Authentication → Sign In / Providers → turn **off** "Allow new users to sign up".
4. Authentication → Users → **Add user** (tick "Auto confirm") twice:
   - `admin@lafragranza.app` with a strong password
   - `shop@lafragranza.app` with another password
5. SQL Editor, run:
   ```sql
   update public.profiles set role = 'admin', name = 'Admin' where email = 'admin@lafragranza.app';
   update public.profiles set name = 'Shop' where email = 'shop@lafragranza.app';
   ```
6. Project Settings → API: copy the **Project URL** and the **anon public** key into `web/config.js`
   (or type them on the app's first screen on each device).

Sign in with just `admin` or `shop` and the password.

### 1b. Perfume list (Retail List 2026)
SQL Editor: run `supabase/003-retail-list-2026.sql`. It replaces all perfumes with the 445 items of
*RETAIL LIST NEW BRANDWISE 2026* at exactly the listed 6 ml / 12 ml prices (one-price items get 12 ml only;
items without a price show "Price not set"). Old bills are not affected.

### 2. Prices
Admin → Perfumes → **Set prices for many perfumes**: enter 30/40/60 ml prices once and apply them to
all perfumes, one brand, one category or only perfumes without a price. Inside a perfume, the same
"Apply these sizes & prices to…" buttons are available.

### 3. Phone notifications for the admin
1. SQL Editor: run `supabase/002-push-notifications.sql`.
2. Edge Functions → Deploy a new function → Via Editor → name `bill-push` → paste
   `supabase/functions/bill-push/index.ts` → Deploy. In the function's settings turn **Verify JWT** off
   (the function only ever pushes real, saved bills, once each).
3. Sign in as admin: the app asks for notification permission. Allow it.
   From then on every bill saved by the shop pushes "New bill LF-0012 · ₹1,250 …" to that phone,
   even when the app is closed. Settings → *Send test notification* checks it any time.
   On iPhone, add the app to the Home Screen first (iOS 16.4+).

### 4. AI
Admin → Settings → Gemini AI: paste a key from aistudio.google.com/apikey → Save & test.
Perfumes → **AI: write notes for all** fills the notes and description of every perfume.
The master prompt is in Settings (default copy: `supabase/ai-master-prompt.txt`).

### Hosting (one time)
Repository → Settings → Pages → Build and deployment → Source: **GitHub Actions**.
After that, every push to `main` publishes the `web/` folder (workflow `.github/workflows/pages.yml`);
run it once by hand from the Actions tab → "Deploy web app to GitHub Pages" → Run workflow.

## Files
- `web/` — the app (index.html, app.js, config.js, supabase-js, icons, service worker)
- `supabase/supabase-setup.sql` — database tables, security rules, live notifications, perfume list
- `supabase/ai-master-prompt.txt` — default AI master prompt (also built into the app)
