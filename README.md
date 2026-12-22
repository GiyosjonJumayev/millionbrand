# Million Brands

A global brand advertising marketplace: a zoomable wall of up to **1,000,000 advertising units**. Visitors explore the wall, click a logo and land on that brand's page. Businesses pick a spot, upload a logo, pay ($1 per unit) and go live after review.

Built from the *Million Brands Startup Concept* document. This is the **MVP** from section 12 of that document, working end to end.

## Run it

```bash
npm install
npm run dev          # http://localhost:3000
```

The first start creates `data/millionbrands.db` with fictional sample brands so the wall isn't empty.

| Account | Email | Password |
|---|---|---|
| Advertiser (demo) | demo@millionbrands.test | demo1234 |
| Admin | admin@millionbrands.test | `ADMIN_PASSWORD` or admin1234 |

Start clean for launch: delete `data/` and run with `SEED=empty ADMIN_PASSWORD=... npm start`.

## Languages

The whole site is in **Uzbek (default), Russian and English**. Every page lives under `/uz`, `/ru` or `/en`; a link without one goes to the visitor's last choice, else their browser language, else Uzbek. Each page tells search engines about its other language versions.

- Interface text is in `src/i18n/dict/{uz,ru,en}.ts`. They are typed against English, so a missing key fails the build.
- Advertisers write their page in one main language and can add translations of the tagline, description and products. Visitors see their own language when it exists, otherwise the original with a short note.
- Search matches every language and both Uzbek scripts: "Toshkent" also finds "Тошкент".
- Server error messages reach the user in their language.

## What works

| Area | Details |
|---|---|
| Logo wall | One `<canvas>` (no DOM node per logo). Spatial index draws only what's on screen; small blocks draw as colour, larger ones load the logo on demand. Drag, wheel, pinch, keyboard, minimap, "find on the wall" search that flies to a brand. |
| Brand pages | Logo, verified badge, category, story, products and services, website, contact form, socials, report button. Save, share, and "show on the wall". Structured data for search engines. |
| Visitors | Category and city lenses that light up matching brands on the wall, a one-time hint for first visitors, brand of the day, newest brands, saved brands (kept on the device, no account), skip link. |
| Search engines | `sitemap.xml` with every public page in three languages, `robots.txt`, `hreflang` links, LocalBusiness data on brand pages. Set `SITE_URL` in production. |
| Directory | Search across name, tagline, description, city and products; category chips, country and city filters, sorting, paging. |
| Buying space | 7 packages from the doc plus any custom size up to 200 × 200. Click the wall to place it (blue free, red taken) or "find a free spot". Live price, preview with your own logo on the wall. |
| Inventory safety | Each sold or held unit is a row in `ad_units` with the unit number as primary key, so two buyers can never get the same unit. Reservation, unit claims and order are one transaction. Holds expire after 15 minutes. |
| Payments | Provider interface. `demo` (default) is a test checkout. `stripe` creates a Stripe Checkout session; only a signed webhook marks an order paid. Payme, Click or Uzum plug in the same way. |
| Moderation | Paid placements wait in the admin review queue. Approve publishes; reject refunds and frees the space. Verified and featured badges, report handling, audit log. |
| Advertiser dashboard | Brands, placement status, 30-day impressions, wall clicks, profile views, website visits, click rate, orders and receipts, profile editing and logo replacement. |
| Business tools | Message inbox with unread count, reply by email or call. Statistics for 7, 30 or 90 days with a funnel from wall to message, change against the previous period, CSV download. QR code (per language) and a "Find us on Million Brands" website badge. Team access: invite people by email as editors. Telegram alerts for new messages and review results (set the `TELEGRAM_*` variables in `.env.example`). |
| Uploads | PNG, JPG, WebP, GIF up to 3 MB, at least 64 × 64. Re-encoded to a 512 px WebP (strips hidden payloads); SVG refused. Brand colour taken from the logo. |
| Accounts | Email and password (scrypt), http-only session cookies, advertiser and admin roles. |

## Checks

```bash
npm run typecheck
npm run build && npm start   # in one terminal
npm run e2e                  # in another: browser tests in all three languages
```

GitHub Actions runs all three on every pull request (`.github/workflows/ci.yml`).

## Stack

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, SQLite (better-sqlite3), sharp.

SQLite keeps the MVP to one process with nothing to install. For production at scale, move to PostgreSQL with `docs/schema.postgres.sql` (same tables), put logos on S3 or Cloudflare R2 behind a CDN, and add Redis if you run several app servers.

## Code map

```
src/lib/config.ts      grid size, packages, prices
src/lib/db.ts          schema and connection
src/lib/inventory.ts   reserve, expire, pay, moderate, free-spot finder
src/lib/brands.ts      search, wall data, analytics, profile validation
src/lib/payments.ts    demo and Stripe providers
src/lib/logo.ts        upload validation and processing
src/lib/seed.ts        fictional sample data
src/i18n/              languages: dictionaries, routing helpers, Uzbek script conversion
src/proxy.ts           sends each visitor to their language
src/components/LogoWall.tsx   the canvas wall
src/app/[lang]/...     pages, one copy per language
src/app/api/...        API routes
tests/e2e.mjs          browser tests
```

## Deploy

`Dockerfile` included. Mount a volume at `/data` and set the variables in `.env.example`. Any host that runs a Node container with a persistent disk works (Railway, Render, Fly.io, a VPS).

## Not in this MVP (roadmap phases 5 and 6)

Uzbek and Russian translations, email notifications, password reset, subscriptions for recurring premium placements, refunds through the provider API (the admin action records the refund; money is returned in the provider's dashboard), rate limiting, and image virus scanning.
