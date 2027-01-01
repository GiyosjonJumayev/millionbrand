# Million Brands

A global brand advertising marketplace: a zoomable wall of up to **1,000,000 advertising units**. Visitors explore the wall, click a logo and land on that brand's page. Businesses pick a spot, upload a logo, pay ($1 per unit) and go live after review.

Built from the *Million Brands Startup Concept* document. This is the **MVP** from section 12 of that document, working end to end.

## Run it

```bash
npm install
npm run dev          # http://localhost:3000
```

`npm run dev` is a try-out copy: the first start creates `data/millionbrands.db` with fictional sample brands and a test checkout. Brand owners sign up for their own account.

| Account | Email | Password |
|---|---|---|
| Owner of two sample brands | demo@millionbrands.test | `SAMPLE_OWNER_PASSWORD`; without it nobody can sign in as them |
| Admin | admin@millionbrands.test | `ADMIN_PASSWORD` or admin1234 |

### The real site

`npm run build && npm start` runs the real site: an empty wall, no demo accounts, no test payments, and two-step sign-in for admins. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` before the first start; without a password one is made up and written to the server log once. Delete `data/` first if it holds sample brands. `DEMO_MODE=true` turns a server into a try-out copy (the tests need that).

### Two dashboards

Everyone signs in at the same page and lands on their own dashboard. Brand owners sign up before they can add a brand or reserve a spot. The public site has no admin or owner buttons, only "Sign in" or "My account".

- **Admin** (`/admin`): overview, things to review, reports by day, week and month (CSV), brand owners, brands, payments, income, bank transfers, and the site's own settings.
- **Brand owner** (`/dashboard`): edit the page, visits today, in 7 and in 30 days with daily, weekly and monthly charts, products, promotion, customers, payments and account.

The frame is `components/ConsoleShell.tsx`, the menus are in `lib/consoleNav.ts`, the words in `i18n/console.ts`, the numbers in `lib/reports.ts`. Visits leave out the people who run the page and search robots; days follow Tashkent time.

## Test version in one page

`npm run build && npm run build:demo` makes `demo/out` (index.html, app.js, app.css): the site's own pages, API and SQLite database running inside the visitor's browser, with sample brands and test payments. It needs no server, so it can be published as a Claude page for trying things out. Each browser has its own copy of the data. Email, Telegram, AI, real payments, file downloads and street maps are not in it. A Node or Next.js feature the site starts to use may need a stand-in in `demo/shims`.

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
| Catalog | Owners list products and services under Catalog: price in so'm, dollars, euros, roubles, tenge, som or lira (or "price on request"), a price note, a square photo, a group and an in-stock switch, with names and descriptions in other languages. Free pages hold 12 items, Page Plus 120, Page Pro 500. Brand pages show the catalog with group chips; visitors add items, see the total and send an order request with their name and phone (no payment on the site). Prices always come from the catalog. The request becomes an "order" lead, a Telegram alert in each person's language and an email to the owner. Owners can turn order requests off. Search engines get an `OfferCatalog` with prices. |
| Automatic translation | Owners write once in their main language. After each save, Claude (Opus 5.5 by default, `AI_MODEL` to change) translates the tagline, description, page sections and catalog into the site's other languages. Translations are kept in a memory keyed by the source text, so unchanged words are never sent twice. An owner's own translation always wins; machine text shows as a hint in the editor and with a small "translated automatically" note on the page. Owners can switch it off. Needs `ANTHROPIC_API_KEY`; without it, owners translate by hand as before. A refused request falls back to another model on Anthropic's side. |
| AI helper | In the profile editor (and when adding a brand), "Write it for me" turns a few words from the owner into a tagline and an about text in the page's main language, using only the facts given; the owner reviews it before it goes in. "Check how my logo reads on the wall" looks at the logo and says, in the owner's language, how it reads at small sizes, the smallest block where it stays recognisable (with a warning if the chosen block is smaller) and block shapes that match the logo's real proportions. Same `ANTHROPIC_API_KEY` as automatic translation; 30 requests per owner per hour. |
| AI assistant on pages | Part of Page Pro. An "Ask a question" button on the brand's page opens a chat that answers in the visitor's language from what the page shows (prices, hours, address, offers, sections) and the owner's notes. It never takes orders, bookings or payments; it points to the button that does. Notes can't hold links, phone or card numbers, because those need an admin's check. Owners switch it on under AI assistant, try it on any plan (20 test questions a day), read chats (kept 90 days) and add answers to questions the page didn't cover. Each page has `ASSISTANT_ANSWERS` answers a month (200); when they run out the button goes away and the owner is told. `ASSISTANT_MODEL` picks another Claude model for these answers. Needs `ANTHROPIC_API_KEY`. |
| Free spots | Admin → Free spots puts a business on the wall without payment: enter a new business or pick one already registered, choose a spot of 10 × 10 units at most (the server refuses more), one free spot per business. It goes live at once, makes no order and never counts as income or as a customer; its units do count as taken on the wall. A business the admin entered is passed to its owner with a private link (works once, 30 days). Admins see why each spot was free, can make a new link and can take the spot back; everything is in the audit history. |
| Ad slots | Brands on the wall rent a place at the top of the directory, by the week (1–4 weeks): for a search word they choose ($15/week; it matches whole words in Latin or Cyrillic, and other businesses' names can't be bought) or at the top of their own business type ($29/week, below the category sponsor). Each word or type has 3 places that rotate on every view; when all are taken, a booking queues for the first free week. Ads are labelled, marked `rel="sponsored"`, appear on the first page only, and count views (not robots) and clicks (once per visitor per hour). Paid through the normal checkout; refunds take the ad down. Owners book and track them on the Promote tab. |
| Weekly summary | Every owner with a live brand gets a weekly summary from the daily job: views on the wall, logo clicks, page visits and taps on call/WhatsApp/website/directions for the last 7 days against the 7 before, new customers and how many wait for a reply, new reviews, their ads' views and clicks, and one next step with a link (add photos, write the about text, add a catalog, get verified, try a featured week). It goes to Telegram when connected, otherwise by email, in the owner's language, once a week. Owners see the same summary and switch it on or off at Dashboard → Weekly summary; every summary ends with a private switch-off link that works without signing in. |
| Starter pages | Free pages for local businesses that haven't joined yet. An admin uploads a list (Excel, CSV or pasted cells, up to 5,000 rows) at `/admin/listings`, sees what will happen to each row, and adds the pages. Each says plainly that nobody has claimed it, stays off the wall, out of the "brands live" figure and out of boosts, and takes no messages or reviews. The owner claims it with a code sent to the email on the page, or by asking an admin to check (phone call, optional document); an admin can undo a claim, which restores the page. Anyone from the business can have the page removed with an emailed code or a request; only hashes are kept, so later uploads skip it. No emails are sent to businesses unless someone asks for a code. A page with too little on it is `noindex`. After claiming, the dashboard leads to a first spot on the wall. |
| City and type pages | Pages for search engines and people looking locally: `/cities`, `/in/<city>` ("Businesses in Tashkent"), `/in/<city>/<type>` ("Food & drink in Tashkent") and `/type/<type>`, in Uz/RU/EN with proper city names (Toshkent / Ташкент / Tashkent). Spellings owners type are folded together ("Toshkent", "Ташкент", "tashkent"). Each page has breadcrumbs, links between cities and types, BreadcrumbList and ItemList data, canonical and language links, business type ads for that city, and a call to add your business. Pages with fewer than 2 brands are `noindex` and left out of the sitemap; the rest are in it. Brand pages and the footer link to them. |
| Map | `/map` shows every live brand as a logo pin on OpenStreetMap, with a list beside it, a business type filter, search by name or city, and "near me", which asks the browser for the visitor's position and lists the nearest brands first with distances (the position is never stored and those answers are never cached). Owners drop an exact pin from My page (click, drag or "use my location"); until then the brand sits near its city centre, spread out so pins don't stack, and is marked "approximate". Brand pages link to their pin. Set `NEXT_PUBLIC_MAP_TILE_URL` to use another tile server. |
| Leads | Every message, and every tap on WhatsApp, the phone number, the website or the map, becomes a lead in the owner's Leads page (the old inbox): a 30-day summary by kind, filters, a status (new, contacted, won, lost), a note and CSV export. The same visitor tapping the same button counts once a day (an anonymous daily key, never the address). Owners with Telegram choose alerts for every lead, messages only, or none. |
| Telegram | "Continue with Telegram" on sign-in and sign-up: the page opens the bot, the person presses Start, and the page signs in by itself (no script from telegram.org; a cookie ties the request to the browser that started it). A Telegram Mini App at `/uz/tg` signs in with Telegram's signed launch data and can open a brand (`startapp=b_<slug>`). New Telegram accounts get alerts at once and can add an email and password later. Admin and two-step accounts must use their password. After deploying, run `npm run telegram:setup` once to set the webhook, the bot commands and the Mini App menu button. |
| Brand pages | A click on a logo opens the brand's own page, built by the owner under My page in a visual editor with a live phone and desktop preview, undo, and "click a part to edit it". The owner picks one of 9 page types (company, shop, menu, services, portfolio, event, links, showcase, advert), the background, accent colour, top, layout, letters and corners, adds, removes, renames and orders buttons, and arranges sections: the built-in ones (offers, about, photos, catalog, reviews, contacts) and their own (text, cards, steps, questions, numbers, team, banner, video, countdown, request form). Photos are re-encoded to WebP without EXIF and get random names. YouTube loads only after a tap. Rules live in `lib/design.ts`; the public page and the preview are the same component, `components/page/BrandPageView.tsx`. |
| Online booking | With Page Plus, customers book a service and a free time on the brand's page. Owners set it up under Booking: services with a length, a price and a limit, opening hours with a break, closed dates, how many customers fit at once, how early and how far ahead people can book, and whether each booking is confirmed at once or answered by hand. A free place is checked again in the transaction that takes it, so two people can't get the same one. The customer gets a private link (no account) to see or cancel the booking, and a reminder a day and two hours before: in Telegram (one tap on the bot), by email if they gave one, and through a calendar file with its own alarms. Owners get each booking on Telegram, by email and as a lead, write down bookings made by phone, and mark who came. Times are kept in UTC and shown on the business's clock. The server looks for due reminders every five minutes by itself (`src/instrumentation.ts`); `POST /api/cron/reminders` with the cron secret does the same. Bookings are deleted a year after they end. Code: `src/lib/booking.ts`, `src/lib/bookingRules.ts`. |
| Coupons | An offer can hand out personal coupons, on any page plan. A visitor takes one without giving a name or number, and shows its QR code in the shop. Any phone with the shop's private link (`/till/<key>`) scans or types the code and marks it as used, once, with the bill if they like. Owners set how long a coupon is good for, how many there are and an end date, and see coupons taken, customers who came and their bills under Offers, in Statistics, in the weekly summary and in the renewal reminders. |
| Following a brand | "Follow on Telegram" on a brand's page opens the bot; pressing Start makes the person a follower, without an account on the site. A new offer goes to followers as one message with a button to the page: ten minutes after it was added, between 9:00 and 21:00 on the business's clock, once a day at most per brand. Ending the offer first stops it. Offers with links, @names, phone or card numbers can be shown on the page but not sent. Every message has a stop button; `/following` lists the brands and `/stop` ends them all. Owners see the number of followers (Offers, Statistics, weekly summary) and a link to share, never who follows. People who block the bot are removed. The server sends by itself every minute; `POST /api/cron/reminders` does the same. Needs the bot; run `npm run telegram:setup` again after an update from an older version, so that Telegram passes on button presses. Code: `src/lib/followers.ts`. |
| Page plans | The page is paid for separately from the wall space, once for a month or a year. Free: 3 page types, 4 photos, 12 products, 2 own sections, and up to 3 promoted brands of other business types at its foot. Page Plus ($4 a month, $24 a year): 5 more types, any colour, all section kinds, online booking, booking and custom buttons, 24 photos, 120 products, 12 sections, no other brands, the cover on directory cards and a higher place there. Page Pro ($9, $79): the advert page, campaign links with their own QR code, visits and contacts, an announcement bar, gradient and pattern backgrounds, 60 photos, 500 products, 30 sections. Owners can try and save everything; visitors see what the plan includes. Paid Plus time waits while Pro runs. The daily cron reminds owners three days before a plan ends; then the page goes back to the free features and nothing is deleted. |
| Visitors | Category and city lenses that light up matching brands on the wall, a one-time hint for first visitors, brand of the day, newest brands, saved brands (kept on the device, no account), skip link. |
| Wall finder | Zoom with buttons, a slider, the mouse wheel, pinch or keys; full-screen wall; a bigger hover card with the logo, type and city. Search by brand name inside a business type, with a link to all results; the directory also filters by type, verified brands and brands with photos. |
| Brand pages | Owners build their page under My page: a 3:1 cover, a photo gallery with captions and a full-size viewer, their own titled sections, opening hours, a WhatsApp button and a maps link. Free pages hold 4 photos and 2 sections. Page Plus ($24 a year) holds 24 photos and 12 sections, shows the cover on directory cards and lists the brand first among brands of its size. Photos are re-encoded to WebP without EXIF and get random names. |
| Own web address | A page can open at its owner's own address, such as `www.mybrand.uz`, for $19 a year. The owner buys the address elsewhere; an admin adds it at the hosting (Admin → Web addresses) and passes on the DNS records, and the site checks them every few minutes. Off until an admin says how many addresses the hosting holds: Railway allows 2 for each service on Hobby and 20 on Pro, the site's own included. On such an address only that page answers: signing in, the dashboard and other brands stay on `SITE_URL`, which must be set. |
| Search engines | `sitemap.xml` with every public page in three languages, `robots.txt`, `hreflang` links, LocalBusiness data on brand pages. Set `SITE_URL` in production. |
| Directory | Search across name, tagline, description, city and products; category chips, country and city filters, sorting, paging. |
| Buying space | 7 packages from the doc plus any custom size up to 200 × 200. Click the wall to place it (blue free, red taken) or "find a free spot". Live price, preview with your own logo on the wall. |
| Inventory safety | Each sold or held unit is a row in `ad_units` with the unit number as primary key, so two buyers can never get the same unit. Reservation, unit claims and order are one transaction. Holds expire after 15 minutes. |
| Payments | Payme and Click (Uzbekistan), Stripe cards, and a `demo` test checkout; turn them on with `PAYMENT_PROVIDERS`. Prices are set in dollars and charged in so'm at `UZS_PER_USD` (shown as ≈ so'm on every price). Payme's Merchant API (`/api/payments/payme`, JSON-RPC, Basic auth with the cashbox key) and Click's Prepare/Complete (`/api/payments/click`, MD5 signature) are the only ways an order becomes paid; each checks the amount and that the units are still held. Printable receipts with seller details, admin refunds (Stripe refunded automatically; Payme and Click flagged to refund in their cabinet), and a reconciliation page with CSV that flags orders paid but not marked, marked without a payment, or refunded at the provider. |
| Bank transfer | For companies in Uzbekistan. An admin fills in the company's bank details in Admin → Bank transfers and switches it on. At checkout a company enters its name, STIR, address and director and at once gets an invoice and a contract in Uzbek, Russian or English (print or save as PDF, amount in words, VAT if set). The order is held until the due day (7 days, changeable) plus two days for the bank. When the money is in the account, an admin marks it paid and the order goes on like any other: review, commission, receipts. Late money still counts if the spot is free, otherwise it lands in "Refunds to finish". Limits: orders of $50 or more (changeable), two unpaid invoices per person, a tenth of the wall for all of them together, no adverts booked by date. One reminder before the due day. The electronic tax invoice (EHF) is still sent by hand, e.g. in Didox, and the contract text needs a lawyer's check. |
| Moderation | Paid placements wait in the admin review queue. Approve publishes; reject refunds and frees the space. Verified and featured badges, report handling, audit log. |
| Advertiser dashboard | Brands, placement status, 30-day impressions, wall clicks, profile views, website visits, click rate, orders and receipts, profile editing and logo replacement. |
| Business tools | Message inbox with unread count, reply by email or call. Statistics for 7, 30 or 90 days with a funnel from wall to message, change against the previous period, CSV download. QR code (per language) and a "Find us on Million Brands" website badge. Team access: invite people by email as editors. Telegram alerts for new messages and review results (set the `TELEGRAM_*` variables in `.env.example`). |
| Ready-made posts | On the Promote page of a live brand: a square post and a story ("We’re on the wall of brands") with the brand’s logo, name and address, plus a caption, in Uzbek, Russian and English. Phones share them straight to Telegram or Instagram; computers save them. The approval email and Telegram message link there. Drawn on the server (`src/lib/shareImage.tsx`) with fonts kept in `src/assets/fonts`. |
| Posters, cards and stickers | On the Promote page of a live brand: an A4 poster, table cards (two on a sheet, cut and fold) and stickers (six on a sheet) with the brand’s logo, colour and QR code, as PDFs in Uzbek, Russian and English. The owner picks the headline: visit the page, see the menu or the products, or leave a review; only what the page really shows is offered, and the code opens that part. Drawn as shapes in `src/lib/printKit.ts` (`pdfkit`, `fontkit`), so the preview and the print are the same drawing. The address in the code comes from `SITE_URL`: set the final domain before owners print. |
| Uploads | PNG, JPG, WebP, GIF up to 3 MB, at least 64 × 64. Re-encoded to a 512 px WebP (strips hidden payloads); SVG refused. Brand colour taken from the logo. |
| Accounts | Email and password (scrypt), http-only session cookies, advertiser and admin roles. Password reset by email (one-hour, single-use link that signs the account out everywhere). Two-step sign-in with an authenticator app, required for admins at launch and open to every owner. |
| Account security | Password rules that block the passwords attackers try first, repeated characters, number runs and the account's own email or name (no "one capital and one symbol" rule). A security page in the dashboard: change password (needs the current one, signs other devices out, emails the owner), a list of signed-in devices with "sign out" and "sign out everywhere else", and two-step sign-in. An email when the account is signed in to from a new address. Content-Security-Policy, no framing, nosniff, HSTS in production and other headers on every response; state-changing requests from other websites are refused; unknown emails take as long to check as real ones; sign-in redirects only go to this site. |
| Trust and safety | Business verification: the owner sends legal name, tax number (STIR) and a registration document (kept private, admins only); an approved request gives the verified badge. Automatic checks flag prohibited words (Uzbek, Russian, English), famous trademarks, copycat names or websites, blank logos and missing contacts in the review queue. Rate limits on sign-in, sign-up, password reset, messages, reports and holds; a hidden bot trap on public forms; lock after 5 wrong passwords. |
| Scam protection | Once a page is public, a new name, logo, website, social link, page-builder link, phone or WhatsApp number waits in the admin queue ("Changes to public pages", old beside new) and visitors keep seeing the old one; other edits, removed links and numbers, and links into the brand's own checked website show at once. Applies to verified brands and starter pages their owner claimed. The owner sees what is waiting, can take it back, and gets the answer by email and Telegram. Email changes are not held. Names that look like a well-known brand or a verified brand here (Cyrillic look-alike letters, numbers for letters, one wrong letter) are pointed out to the owner while typing and to the reviewer; nothing is blocked automatically. Order, request and message forms of brands that aren't verified say not to pay in advance. |
| Growth | Rising price: $1 a unit for the first 100,000 sold, then $1.50, $2 and $3 (`PRICE_STEPS` in `config.ts`); the page shows how many units are left at today's price. A 200 × 200 centre zone at double price, with "find a centre spot". Upgrades from the dashboard: featured on the home page or category sponsor by the week, grow a block, buy a centre block. Renewal reminders by email and Telegram before they end. Invite links: the friend's first payment of $20 or more gives both sides $10 credit (taken back if that order is refunded), spent automatically at checkout. Partner and promo codes (percent or fixed, limits, expiry) made by admins. Owner offers with coupon codes, shown as badges on the wall and directory. Customer reviews (one per account, moderated, owner replies) with star ratings in search results. Treasure hunt: admins hide prizes on brand pages and visitors find them. |
| Sales agents | People who sign up shops in person. Admin → Sales agents makes an existing account an agent with its own code, sets the general commission (20% of the money a shop pays in its first 12 months unless changed there) or an agent's own rate, and shows sales, commission and what is owed. The agent's page has a QR code and link for the shop's phone; a code can also be typed at sign-up. Commission on wall space waits until the logo is approved, a refund takes it back, and money handed over is recorded by the admin. A shop brought by an agent earns no invite credit for anyone. |
| Page set-up by our team | An owner who can't or doesn't want to build a page opens "Set-up help", writes a few words, adds photos or a PDF price list, and pays the set-up price ($19) or asks for it free, which an admin accepts or not. Admin → Page set-up lists the requests; the admin builds the page in the owner's own editor and can put the owner's photos on it. Then the owner says it is good or what to change; no answer for 7 days counts as good. Both sides can write to each other, by email and Telegram too. While an admin is working the owner's page texts and design are locked, and the editors refuse to save over someone else's newer version. Declining a paid request refunds it. Admins can also start on a page free for an owner who asked in person, and change the price, the promised working days and whether owners may ask for it free. Sent files are private and deleted when the set-up ends. |
| For business page | `/business` in three languages: live numbers (brands, logo views in 30 days, messages), what one payment gets, every boost with its price, four steps, an FAQ for owners and a closing call to action. Linked from the header, footer, home page and sitemap. |
| Phones | A menu button in the header on phones and tablets with search, directory, business page, pricing, saved brands and sign-in or dashboard; it closes after a choice or with Escape. Package cards sit two to a row on phones. |
| Revenue | Launch week at checkout: a featured week on the home page for $29 instead of $49, starting when the logo is approved. Brand of the day booked by date ($19 a day, one brand per date, labelled "Promoted"), with rotation on unbooked days. Win-back email: the daily job writes once to people whose checkout lapsed unpaid, says whether the spot is still free and includes a single-use 10% code for 3 days (`RECOVERY_PERCENT`). Admin revenue page: today, 7 days, period and all-time takings, revenue per day, average order, checkout conversion, launch week take-up, money won back by email, repeat customers, refunds, split by product and payment method, top customers, CSV for accounting. |
| Scale | The wall comes in three parts: a small summary with the big blocks, one 1000 × 1000 overview image for far zoom, 100 × 100 tiles with the blocks of 16 units or more, and 25 × 25 fine tiles with the smaller blocks, loaded only at deep zoom. Overview and tiles are addressed by the wall's version (bumped by database triggers), so browsers, the service worker and a CDN can keep them forever. Unit totals are kept by triggers; home page queries are cached per wall version; the home page itself is cached for 10 seconds and refreshed after any change through the APIs. `npm run loadtest` fills a throwaway copy to a full million units and sends 10,000 visitors. |
| App | Installable web app: manifest, icons, a service worker that keeps visited public pages and versioned wall data for weak connections, an offline page, and an "Install the app" button (with Add to Home Screen steps on iPhone). |
| Countries | Uzbekistan, Kazakhstan, Kyrgyzstan and Turkey. A brand's country sets its payment methods (Payme and Click for Uzbekistan, cards elsewhere until Kaspi, Freedom Pay, iyzico and others are connected) and shows prices in tenge, som or lira next to dollars. Admin overview lists each country's methods and rate. Kazakh and Turkish translations of the visitor pages are ready as drafts (`NEXT_PUBLIC_LOCALES`). |
| Launch readiness | Admin → Launch: a checklist of what this server still needs before it takes real money (https address, real payment keys, test checkout off, so'm rate, email, receipt details, default admin password, two-step sign-in, demo mode, sample brands, daily job, backups, Telegram), each with how to fix it, in three languages. Database backups: daily from the cron job and on demand, kept 14 days (`BACKUP_KEEP`, `BACKUP_DIR`), downloadable by admins. `GET /api/health` for uptime monitors and the Docker `HEALTHCHECK`. Unexpected errors are logged as one JSON line each. |
| Help page | `/help`: 38 questions from owners, with search (any Uzbek apostrophe, Latin or Cyrillic), a link to each answer, live prices and this server's payment methods. Linked from the footer, the menu, the dashboard, checkout and the owners' page. Contacts come from `SUPPORT_TELEGRAM`, `SUPPORT_EMAIL` and `SUPPORT_PHONE`. A feature that changes how something works should update its answer in `src/i18n/help/` (en, ru, uz). |
| Problem alerts | Admins get a Telegram message (email without Telegram) when a page crashes, a payment can't be opened, confirmed or refunded, a provider's calls are refused, payments don't add up, nobody finishes paying, email fails, the daily job or backup is missed, the disk fills up, the database stops answering, or the site was down. One message when it starts, a reminder a day, one when it is over, at most 10 an hour (`PROBLEM_ALERTS_PER_HOUR`). Admin → Problems lists them. |
| Admin tools | Users (search, suspend, reactivate), verification queue, review waiting times, report age and average response time, full audit history with filters, payments, security. |

## Checks

```bash
npm run typecheck
npm run build && npm start   # in one terminal
npm run e2e                  # in another: browser tests in all three languages
npm run test:orders          # emails, declined logos, refunds to finish, late payments (same server settings)
npm run test:bank            # bank transfer: settings, invoice and contract, holds, limits, marking paid, late money, refunds
npm run test:payments        # Payme and Click protocol tests (start the server with the test keys from ci.yml)
npm run test:trust           # verification, password reset, rate limits, suspension, two-step sign-in
npm run test:growth          # price steps, centre zone, credit, referrals, promo codes, upgrades, offers, reviews, hunts
npm run test:scale           # wall tiles and caching, installable app, cached home page, countries
npm run test:security        # security headers, cross-site lock, password rules, sessions, sign-in alerts
npm run test:launch          # health check, launch checklist, backups and their downloads
npm run test:leads           # leads from taps and messages, Telegram alerts, statuses, CSV
npm run test:map             # map pins, filters, near me, owner pin, small-phone layout
npm run test:catalog         # prices, photos, stock, limits, order requests, alerts, editor
npm run test:translate       # automatic translation with a stand-in Claude API (ANTHROPIC_BASE_URL=http://127.0.0.1:3998)
npm run test:assist          # AI helper: drafting texts, logo checks, editor and sign-up flow (same stand-in API)
npm run test:import          # import from screenshots and price lists: reading, checking, saving, limits (same stand-in API)
npm run test:assistant       # assistant on brand pages: what it knows, limits, chats, unanswered questions, both screens (same stand-in API)
npm run test:ads             # ad slots: booking, word rules, search and type pages, lanes, clicks, refunds, owner view
npm run test:digest          # weekly summary: numbers, email and Telegram, once a week, switch-off link, dashboard
npm run test:places          # city and type pages: spellings, languages, noindex, sitemap, links, ads
npm run test:telegram        # Telegram sign-in through the bot, Mini App, Telegram-only accounts
npm run test:builder         # page types, design, buttons, sections, page plans, campaign links, the editor
npm run test:pages           # page builder, Page Plus, brand page, directory filters, wall zoom and search
npm run test:revenue         # launch week, Brand of the day, win-back emails, revenue page and CSV, business page, phone menu
npm run test:listings        # starter pages: list upload, unclaimed pages, claims by code and review, undo, removal, first spot
npm run test:agents          # sales agents: codes, commission, refunds, payments to agents, who may see what
npm run test:setups          # page set-up by our team: asking free or paying, messages, files, checking, refunds, locks
npm run test:share           # ready-made posts: pictures in three languages, who may draw them, caption, sharing from a phone
npm run test:address         # own web addresses: buying, DNS records, the page there, what stays closed, ending (ADDRESS_DNS=127.0.0.1:3997 ADDRESS_ORIGIN=http://127.0.0.1:3000)
npm run test:print           # posters, table cards and stickers: every code scans, sizes, who may draw them, headline choices
npm run test:safety          # changes to public pages wait for an admin, look-alike names, the "don't pay in advance" note
npm run test:follow          # following a brand on Telegram: the bot, one message a day, night, stopping, blocked bots, owners' numbers
npm run test:coupons         # coupons: taking, limits, the shop's phone and camera, two phones at once, undo, numbers, three languages
npm run loadtest             # full million-unit wall, 10,000 visitors (after npm run build; takes a few minutes)
```

GitHub Actions runs all of them on every pull request (`.github/workflows/ci.yml`).

## Stack

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, SQLite (better-sqlite3), sharp.

SQLite keeps the MVP to one process with nothing to install. For production at scale, move to PostgreSQL with `docs/schema.postgres.sql` (same tables), put logos on S3 or Cloudflare R2 behind a CDN, and add Redis if you run several app servers.

## Code map

```
src/lib/config.ts      grid size, packages, prices
src/lib/db.ts          schema and connection
src/lib/inventory.ts   reserve, expire, pay, moderate, free-spot finder
src/lib/brands.ts      search, wall data, analytics, profile validation
src/lib/payments.ts    provider list, checkout links, Stripe
src/lib/bank.ts        bank transfer: our details, invoices, holds, marking paid (words.ts writes amounts out)
src/lib/payme.ts       Payme Merchant API (JSON-RPC)
src/lib/click.ts       Click Prepare / Complete
src/lib/reconcile.ts   orders against payments
src/lib/ratelimit.ts   rate limits and the bot trap
src/lib/totp.ts        authenticator codes for two-step sign-in
src/lib/mail.ts        email (Resend, SMTP, or the server log in development)
src/lib/problems.ts    what is wrong with the site, and telling admins (words in src/i18n/alerts.ts)
src/lib/watch.ts       the checks the site runs on itself every five minutes
src/lib/notices.ts     messages about payments, reviews and what waits for an admin
src/lib/followers.ts   people who follow a brand on Telegram, and the messages about new offers
src/lib/coupons.ts     coupons customers show in the shop, and the shop's private link
src/lib/screening.ts   automatic checks before review
src/lib/changes.ts     new names, logos and links on public pages, waiting for an admin
src/lib/links.ts       which page links visitors may see
src/lib/lookalike.ts   names that look like a well-known one
src/lib/verification.ts business verification documents
src/lib/listings.ts    starter pages: reading lists, claims, removals
src/lib/growth.ts      credit, referrals, promo codes, sponsorships, upgrades
src/lib/agents.ts      sales agents: codes, commission, payments to them
src/lib/setups.ts      page set-up by our team: requests, files, steps, price
src/lib/community.ts   offers, reviews, treasure hunts
src/lib/wall.ts        wall summary, tiles, fine tiles and overview image, cached per version
src/lib/markets.ts     countries: payment methods and local currency
src/lib/logo.ts        upload validation and processing
src/lib/seed.ts        fictional sample data
src/i18n/              languages: dictionaries, routing helpers, Uzbek script conversion
src/proxy.ts           sends each visitor to their language
src/components/LogoWall.tsx   the canvas wall
src/app/[lang]/...     pages, one copy per language
src/app/api/...        API routes
tests/e2e.mjs          browser tests
tests/payments.mjs     payment protocol tests
```

## Deploy

`Dockerfile` included. Mount a volume at `/data` and set the variables in `.env.example`. Any host that runs a Node container with a persistent disk works (Railway, Render, Fly.io, a VPS).

Serve it over HTTPS only: the app sends HSTS in production (set `HSTS=off` while testing on plain HTTP). Set `SITE_URL` to the public address; it is also accepted as the origin of form posts when a proxy rewrites the Host header.

Schedule `POST /api/cron/daily` once a day with `Authorization: Bearer $CRON_SECRET`. It sends renewal reminders and win-back emails, clears expired holds and backs up the database. Before launch, open Admin → Launch and clear every red row. Point an uptime monitor at `/api/health`.

The site checks itself every five minutes, but it can't report that it is down. `.github/workflows/uptime.yml` looks from outside about every ten minutes and writes to Telegram. It needs the repository secrets `SITE_URL`, `CRON_SECRET`, `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` (Admin → Problems shows the number), and optionally the variable `ALERT_LANG` (uz, ru, en). GitHub switches scheduled jobs off after 60 days without a commit to a public repository; in a private one each run uses a paid minute.

## Scale notes

Measured with `npm run loadtest` on one Node process (4 shared CPU cores, load generator on the same machine). The full results are in the project files.

- Realistic full wall (about 45,000 blocks, 1,000,000 units): 10,000 visitors in 222 s, each loading the home page, the summary, the overview and 9 tiles (120,000 requests). Home page p95 0.9 s, summary p95 0.8 s, tiles p95 1.0 s. 129 of 90,000 tile requests failed, from the 1,800 connections the test machine held open at once.
- Worst case (a million separate 1 × 1 brands): small blocks now come in 25 × 25 fine tiles of about 54 KB (fine p95 0.5 s with 600 visitors), instead of 100 × 100 tiles of about 870 KB. The overview is a 256-colour PNG of about 980 KB, down from 3.4 MB.
- In production put a CDN in front: overview and tiles with `?v=` are immutable, and the home page sends `s-maxage`. Run several app processes (SQLite allows many readers), and move to PostgreSQL when writes grow.

## Still to come

All seven roadmap phases are in. Next: connect local payment providers in Kazakhstan (Kaspi Pay, Freedom Pay), Kyrgyzstan and Turkey (iyzico, PayTR) once merchant contracts exist; native-speaker review of Uzbek, Russian, Kazakh and Turkish texts; iOS and Android apps if usage of the installed web app justifies them.
