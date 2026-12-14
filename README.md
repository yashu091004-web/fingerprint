# visitor counter test

A static page that says "hello bitches", logs every visit, and an admin-only page to see them.
Built to test how the site scales and how usable it is.

- `/` (index.html): the public page. On load it computes a FingerprintJS visitor ID and logs one visit.
- `/admin` (admin.html): admin dashboard, locked with an admin key. It shows total visits, unique visitors,
  today, last hour, visits per day and the latest 200 visits (time, visitor ID, IP, country, browser/OS,
  language, timezone, screen, referrer). It refreshes every 10 s.

## Backend

Supabase project `fp-bench` (`rtidyyhiyhksjlgtvjfk`). The browser only talks to three SQL functions:

| function | who | does |
|---|---|---|
| `log_visit(p jsonb)` | anyone | inserts one row into `public.visits`; IP and country come from the request headers |
| `admin_stats(p_key, p_limit)` | admin key only | counts, visits per day, latest rows |
| `admin_clear(p_key, p_only_loadtest)` | admin key only | deletes load-test rows (or all rows) |

The `visits` table has row level security with no policies, so the public key cannot read or change it directly.
Only a SHA-256 hash of the admin key is stored, in `private.admin_key`. The key itself is not in this repo.

To change the admin key, run this in the Supabase SQL editor:

```sql
update private.admin_key set key_hash = encode(extensions.digest('NEW-KEY', 'sha256'), 'hex');
```

## Run

```
npm install
npm run dev        # http://localhost:5173  and  /admin.html
npm run build      # static files in dist/
```

## Load test

```
npm run loadtest                                   # 500 visits, 25 at a time
npm run loadtest -- 2000 100                       # 2000 visits, 100 at a time
npm run loadtest -- 500 50 https://fingerprints-seven.vercel.app/   # also fetch the page each time
```

Load-test rows are tagged and can be removed with **Clear load-test rows** on the admin page.
