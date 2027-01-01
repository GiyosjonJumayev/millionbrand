import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { ensureAdmin, seedDatabase } from "./seed";
import { siteDay } from "./day";

/**
 * SQLite keeps the MVP self-contained: `npm run dev` works with no services.
 * The schema is plain SQL and maps 1:1 to PostgreSQL (see docs/schema.postgres.sql)
 * for production.
 */

export const DATA_DIR = process.env.DATA_DIR ?? path.join(process.cwd(), "data");
export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'advertiser' CHECK (role IN ('advertiser','admin')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS brands (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  tagline TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL REFERENCES categories(slug),
  country TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  website TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  socials TEXT NOT NULL DEFAULT '{}',
  color TEXT NOT NULL DEFAULT '#1d4ed8',
  logo_file TEXT,
  logo_version INTEGER NOT NULL DEFAULT 1,
  verified INTEGER NOT NULL DEFAULT 0,
  featured INTEGER NOT NULL DEFAULT 0,
  rights_confirmed INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','live','hidden')),
  is_sample INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS brands_category ON brands(category);
CREATE INDEX IF NOT EXISTS brands_user ON brands(user_id);

CREATE TABLE IF NOT EXISTS products_services (
  id INTEGER PRIMARY KEY,
  brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'product' CHECK (kind IN ('product','service')),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price_text TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0
);

-- A placement is the rectangle a brand occupies on the wall.
CREATE TABLE IF NOT EXISTS placements (
  id INTEGER PRIMARY KEY,
  brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  x INTEGER NOT NULL, y INTEGER NOT NULL, w INTEGER NOT NULL, h INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('reserved','in_review','live','rejected','expired','cancelled')),
  expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  published_at TEXT
);
CREATE INDEX IF NOT EXISTS placements_status ON placements(status);
CREATE INDEX IF NOT EXISTS placements_brand ON placements(brand_id);

-- ad_units: one row per SOLD or HELD unit (sparse). The primary key makes double-selling
-- impossible: two transactions cannot both insert the same unit.
CREATE TABLE IF NOT EXISTS ad_units (
  unit INTEGER PRIMARY KEY,
  placement_id INTEGER NOT NULL REFERENCES placements(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ad_units_placement ON ad_units(placement_id);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  placement_id INTEGER NOT NULL REFERENCES placements(id),
  units INTEGER NOT NULL,
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL CHECK (status IN ('pending','paid','refunded','cancelled','expired')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  paid_at TEXT
);

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  provider TEXT NOT NULL,
  provider_ref TEXT,
  amount_cents INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('created','succeeded','failed','refunded')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  refunded_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS payments_ref ON payments(provider, provider_ref);

-- Daily counters keep analytics small at a million brands.
CREATE TABLE IF NOT EXISTS analytics_events (
  brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('impression','wall_click','profile_view','website_click','contact_click','whatsapp_click','call_click','map_click','telegram_click','link_click')),
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (brand_id, day, type)
);

CREATE TABLE IF NOT EXISTS moderation_reviews (
  id INTEGER PRIMARY KEY,
  placement_id INTEGER NOT NULL REFERENCES placements(id),
  reviewer_id INTEGER NOT NULL REFERENCES users(id),
  decision TEXT NOT NULL CHECK (decision IN ('approved','rejected')),
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY,
  brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS enquiries (
  id INTEGER PRIMARY KEY,
  brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  name TEXT NOT NULL, email TEXT NOT NULL, message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY,
  actor_id INTEGER,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id INTEGER,
  data TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

/** Additive migrations for databases created by earlier versions. */
function migrate(db: Database.Database) {
  const has = (table: string, col: string) =>
    (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).some((c) => c.name === col);
  // Build workers open the database at the same time, so two of them can both see a
  // column missing; the second ALTER then fails with "duplicate column name".
  const addCol = (sql: string) => {
    try {
      db.exec(sql);
    } catch (e) {
      if (!/duplicate column name/i.test(String(e))) throw e;
    }
  };
  // Phase 1: brand content in three languages.
  if (!has("brands", "main_lang")) addCol("ALTER TABLE brands ADD COLUMN main_lang TEXT NOT NULL DEFAULT 'en'");
  if (!has("brands", "i18n")) addCol("ALTER TABLE brands ADD COLUMN i18n TEXT NOT NULL DEFAULT '{}'");
  if (!has("products_services", "i18n")) addCol("ALTER TABLE products_services ADD COLUMN i18n TEXT NOT NULL DEFAULT '{}'");
  if (!has("users", "lang")) addCol("ALTER TABLE users ADD COLUMN lang TEXT NOT NULL DEFAULT 'uz'");
  if (!has("orders", "amount_uzs")) addCol("ALTER TABLE orders ADD COLUMN amount_uzs INTEGER NOT NULL DEFAULT 0");
  if (!has("orders", "refunded_at")) addCol("ALTER TABLE orders ADD COLUMN refunded_at TEXT");
  // Phase 3: inbox, team access, Telegram alerts.
  if (!has("enquiries", "read_at")) addCol("ALTER TABLE enquiries ADD COLUMN read_at TEXT");
  if (!has("enquiries", "phone")) addCol("ALTER TABLE enquiries ADD COLUMN phone TEXT NOT NULL DEFAULT ''");
  if (!has("users", "telegram_chat_id")) addCol("ALTER TABLE users ADD COLUMN telegram_chat_id TEXT");
  if (!has("users", "telegram_link_token")) addCol("ALTER TABLE users ADD COLUMN telegram_link_token TEXT");
  db.exec(`
    CREATE TABLE IF NOT EXISTS brand_members (
      brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'editor' CHECK (role IN ('editor')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (brand_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS brand_invites (
      id INTEGER PRIMARY KEY,
      brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
      email TEXT NOT NULL,
      invited_by INTEGER NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (brand_id, email)
    );
    CREATE INDEX IF NOT EXISTS idx_enquiries_brand ON enquiries(brand_id, id);
    -- Phase 4: local payments. Each provider keeps its own transaction log so we can
    -- answer its status checks and reconcile.
    CREATE TABLE IF NOT EXISTS payme_transactions (
      id INTEGER PRIMARY KEY,
      paycom_id TEXT NOT NULL UNIQUE,
      paycom_time INTEGER NOT NULL,
      order_id INTEGER NOT NULL REFERENCES orders(id),
      amount INTEGER NOT NULL,
      state INTEGER NOT NULL,
      reason INTEGER,
      create_time INTEGER NOT NULL,
      perform_time INTEGER NOT NULL DEFAULT 0,
      cancel_time INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_payme_order ON payme_transactions(order_id);
    CREATE TABLE IF NOT EXISTS click_transactions (
      id INTEGER PRIMARY KEY,
      click_trans_id TEXT NOT NULL UNIQUE,
      click_paydoc_id TEXT,
      order_id INTEGER NOT NULL REFERENCES orders(id),
      amount REAL NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('prepared','completed','cancelled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_click_order ON click_transactions(order_id);
    -- Phase 5: trust and safety.
    CREATE TABLE IF NOT EXISTS password_resets (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS mfa_challenges (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS mail_outbox (
      id INTEGER PRIMARY KEY,
      to_email TEXT NOT NULL,
      subject TEXT NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('queued','sent','failed','logged')),
      error TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS brand_verifications (
      id INTEGER PRIMARY KEY,
      brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id),
      legal_name TEXT NOT NULL,
      tax_id TEXT NOT NULL,
      file TEXT NOT NULL,
      file_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
      notes TEXT NOT NULL DEFAULT '',
      reviewer_id INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      decided_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_verif_brand ON brand_verifications(brand_id, id);
    CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_log(action, id);
  `);
  if (!has("users", "totp_secret")) addCol("ALTER TABLE users ADD COLUMN totp_secret TEXT");
  if (!has("users", "totp_enabled")) addCol("ALTER TABLE users ADD COLUMN totp_enabled INTEGER NOT NULL DEFAULT 0");
  if (!has("users", "totp_last_step")) addCol("ALTER TABLE users ADD COLUMN totp_last_step INTEGER NOT NULL DEFAULT 0");
  if (!has("reports", "closed_at")) addCol("ALTER TABLE reports ADD COLUMN closed_at TEXT");
  if (!has("reports", "closed_by")) addCol("ALTER TABLE reports ADD COLUMN closed_by INTEGER");
  // Phase 6: growth. Orders can be for wall space or for upgrades of a brand already on the wall.
  if (!has("orders", "kind")) addCol("ALTER TABLE orders ADD COLUMN kind TEXT NOT NULL DEFAULT 'placement'");
  if (!has("orders", "recovery_sent_at")) addCol("ALTER TABLE orders ADD COLUMN recovery_sent_at TEXT");
  if (!has("orders", "meta")) addCol("ALTER TABLE orders ADD COLUMN meta TEXT NOT NULL DEFAULT '{}'");
  if (!has("orders", "list_cents")) addCol("ALTER TABLE orders ADD COLUMN list_cents INTEGER");
  if (!has("orders", "promo_code")) addCol("ALTER TABLE orders ADD COLUMN promo_code TEXT");
  if (!has("orders", "discount_cents")) addCol("ALTER TABLE orders ADD COLUMN discount_cents INTEGER NOT NULL DEFAULT 0");
  if (!has("orders", "credit_cents")) addCol("ALTER TABLE orders ADD COLUMN credit_cents INTEGER NOT NULL DEFAULT 0");
  if (!has("orders", "expires_at")) addCol("ALTER TABLE orders ADD COLUMN expires_at TEXT");
  if (!has("brands", "featured_until")) addCol("ALTER TABLE brands ADD COLUMN featured_until TEXT");
  if (!has("brands", "featured_reminded")) addCol("ALTER TABLE brands ADD COLUMN featured_reminded TEXT");
  if (!has("users", "ref_code")) addCol("ALTER TABLE users ADD COLUMN ref_code TEXT");
  if (!has("users", "referred_by")) addCol("ALTER TABLE users ADD COLUMN referred_by INTEGER");
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_ref ON users(ref_code);
    CREATE TABLE IF NOT EXISTS credits (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      amount_cents INTEGER NOT NULL,
      reason TEXT NOT NULL CHECK (reason IN ('referral','referred','order','order_returned','admin')),
      order_id INTEGER REFERENCES orders(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_credits_user ON credits(user_id);
    CREATE TABLE IF NOT EXISTS promo_codes (
      code TEXT PRIMARY KEY,
      percent INTEGER NOT NULL CHECK (percent BETWEEN 1 AND 100),
      partner TEXT NOT NULL DEFAULT '',
      max_uses INTEGER,
      expires_at TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS sponsorships (
      id INTEGER PRIMARY KEY,
      category TEXT NOT NULL,
      brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
      order_id INTEGER NOT NULL REFERENCES orders(id),
      starts_at TEXT NOT NULL,
      ends_at TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('held','active','cancelled')),
      reminded INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_sponsor_cat ON sponsorships(category, status, ends_at);
    CREATE TABLE IF NOT EXISTS spotlights (
      id INTEGER PRIMARY KEY,
      day TEXT NOT NULL,
      brand_id INTEGER NOT NULL REFERENCES brands(id),
      order_id INTEGER NOT NULL REFERENCES orders(id),
      status TEXT NOT NULL CHECK (status IN ('held','active','cancelled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE UNIQUE INDEX IF NOT EXISTS spotlight_day ON spotlights(day) WHERE status IN ('held','active');
    CREATE TABLE IF NOT EXISTS brand_offers (
      id INTEGER PRIMARY KEY,
      brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      code TEXT NOT NULL DEFAULT '',
      ends_at TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_offers_brand ON brand_offers(brand_id, active);
    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY,
      brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      body TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
      reply TEXT,
      reply_at TEXT,
      decided_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (brand_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_reviews_brand ON reviews(brand_id, status);
    CREATE TABLE IF NOT EXISTS hunts (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      starts_at TEXT NOT NULL,
      ends_at TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS hunt_spots (
      id INTEGER PRIMARY KEY,
      hunt_id INTEGER NOT NULL REFERENCES hunts(id) ON DELETE CASCADE,
      brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
      hint TEXT NOT NULL,
      prize TEXT NOT NULL,
      code TEXT NOT NULL DEFAULT '',
      UNIQUE (hunt_id, brand_id)
    );
  `);

  // Phase 7: the wall's version number. Triggers bump it whenever what the wall shows
  // changes, so the server can cache wall data and browsers can cache it forever per version.
  db.exec(`
    CREATE TABLE IF NOT EXISTS counters (key TEXT PRIMARY KEY, value INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS ops_state (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')));
    INSERT OR IGNORE INTO counters (key, value) VALUES ('wall', 1);
    CREATE INDEX IF NOT EXISTS placements_live_y ON placements(status, y, x);
    CREATE TRIGGER IF NOT EXISTS wall_place_ins AFTER INSERT ON placements WHEN NEW.status = 'live'
      BEGIN UPDATE counters SET value = value + 1 WHERE key = 'wall'; END;
    CREATE TRIGGER IF NOT EXISTS wall_place_upd AFTER UPDATE ON placements WHEN NEW.status = 'live' OR OLD.status = 'live'
      BEGIN UPDATE counters SET value = value + 1 WHERE key = 'wall'; END;
    CREATE TRIGGER IF NOT EXISTS wall_place_del AFTER DELETE ON placements WHEN OLD.status = 'live'
      BEGIN UPDATE counters SET value = value + 1 WHERE key = 'wall'; END;
    CREATE TRIGGER IF NOT EXISTS wall_brand_upd AFTER UPDATE OF slug, name, color, logo_version, status, category, city ON brands
      WHEN NEW.slug IS NOT OLD.slug OR NEW.name IS NOT OLD.name OR NEW.color IS NOT OLD.color OR NEW.logo_version IS NOT OLD.logo_version
        OR NEW.status IS NOT OLD.status OR NEW.category IS NOT OLD.category OR NEW.city IS NOT OLD.city
      BEGIN UPDATE counters SET value = value + 1 WHERE key = 'wall'; END;
    CREATE TRIGGER IF NOT EXISTS wall_brand_del AFTER DELETE ON brands
      BEGIN UPDATE counters SET value = value + 1 WHERE key = 'wall'; END;
    CREATE INDEX IF NOT EXISTS brands_status ON brands(status);

    -- Units sold (live or in review) and held (reserved), kept as running totals.
    INSERT OR IGNORE INTO counters (key, value) VALUES
      ('sold', (SELECT COALESCE(SUM(w * h), 0) FROM placements WHERE status IN ('live','in_review'))),
      ('held', (SELECT COALESCE(SUM(w * h), 0) FROM placements WHERE status = 'reserved'));
    CREATE TRIGGER IF NOT EXISTS units_ins AFTER INSERT ON placements BEGIN
      UPDATE counters SET value = value + NEW.w * NEW.h
        WHERE key = CASE WHEN NEW.status IN ('live','in_review') THEN 'sold' WHEN NEW.status = 'reserved' THEN 'held' END;
    END;
    CREATE TRIGGER IF NOT EXISTS units_upd AFTER UPDATE OF status, w, h ON placements BEGIN
      UPDATE counters SET value = value - OLD.w * OLD.h
        WHERE key = CASE WHEN OLD.status IN ('live','in_review') THEN 'sold' WHEN OLD.status = 'reserved' THEN 'held' END;
      UPDATE counters SET value = value + NEW.w * NEW.h
        WHERE key = CASE WHEN NEW.status IN ('live','in_review') THEN 'sold' WHEN NEW.status = 'reserved' THEN 'held' END;
    END;
    CREATE TRIGGER IF NOT EXISTS units_del AFTER DELETE ON placements BEGIN
      UPDATE counters SET value = value - OLD.w * OLD.h
        WHERE key = CASE WHEN OLD.status IN ('live','in_review') THEN 'sold' WHEN OLD.status = 'reserved' THEN 'held' END;
    END;
  `);

  // Security round: where each session signed in from, and addresses a user has signed in from before.
  if (!has("sessions", "ip")) addCol("ALTER TABLE sessions ADD COLUMN ip TEXT NOT NULL DEFAULT ''");
  if (!has("sessions", "ua")) addCol("ALTER TABLE sessions ADD COLUMN ua TEXT NOT NULL DEFAULT ''");
  if (!has("sessions", "created_at")) addCol("ALTER TABLE sessions ADD COLUMN created_at TEXT NOT NULL DEFAULT ''");
  if (!has("sessions", "last_seen")) addCol("ALTER TABLE sessions ADD COLUMN last_seen TEXT NOT NULL DEFAULT ''");
  db.exec(`
    CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
    CREATE TABLE IF NOT EXISTS login_ips (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      ip TEXT NOT NULL,
      first_seen TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, ip)
    );
  `);

  // Brand pages: owners add a cover, photos, their own sections, opening hours and WhatsApp. Page Plus raises the limits.
  if (!has("brands", "cover_file")) addCol("ALTER TABLE brands ADD COLUMN cover_file TEXT");
  if (!has("brands", "hours")) addCol("ALTER TABLE brands ADD COLUMN hours TEXT NOT NULL DEFAULT ''");
  if (!has("brands", "whatsapp")) addCol("ALTER TABLE brands ADD COLUMN whatsapp TEXT NOT NULL DEFAULT ''");
  if (!has("brands", "plus_until")) addCol("ALTER TABLE brands ADD COLUMN plus_until TEXT");
  db.exec(`
    CREATE TABLE IF NOT EXISTS brand_photos (
      id INTEGER PRIMARY KEY,
      brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
      file TEXT NOT NULL,
      caption TEXT NOT NULL DEFAULT '',
      w INTEGER NOT NULL,
      h INTEGER NOT NULL,
      position INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS brand_photos_brand ON brand_photos(brand_id, position);
    CREATE TABLE IF NOT EXISTS brand_sections (
      id INTEGER PRIMARY KEY,
      brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      position INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS brand_sections_brand ON brand_sections(brand_id, position);
  `);

  // Telegram sign-in: accounts made or reached through Telegram, and one-time sign-in requests through the bot.
  if (!has("users", "telegram_id")) addCol("ALTER TABLE users ADD COLUMN telegram_id TEXT");
  if (!has("users", "telegram_username")) addCol("ALTER TABLE users ADD COLUMN telegram_username TEXT");
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS users_telegram ON users(telegram_id) WHERE telegram_id IS NOT NULL;
    CREATE TABLE IF NOT EXISTS telegram_logins (
      token_hash TEXT PRIMARY KEY,
      browser_hash TEXT NOT NULL,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL,
      approved_at TEXT,
      used_at TEXT
    );
  `);

  // Statistics count taps on WhatsApp, phone and map too: widen the old CHECK by rebuilding the table once.
  const ae = db.prepare("SELECT sql FROM sqlite_master WHERE name = 'analytics_events'").get() as { sql: string } | undefined;
  if (ae && !ae.sql.includes("telegram_click")) {
    db.pragma("foreign_keys = OFF");
    db.transaction(() => {
      db.exec(`
        CREATE TABLE analytics_events_new (
          brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
          day TEXT NOT NULL,
          type TEXT NOT NULL CHECK (type IN ('impression','wall_click','profile_view','website_click','contact_click','whatsapp_click','call_click','map_click','telegram_click','link_click')),
          count INTEGER NOT NULL DEFAULT 0,
          PRIMARY KEY (brand_id, day, type)
        );
        INSERT INTO analytics_events_new SELECT brand_id, day, type, count FROM analytics_events;
        DROP TABLE analytics_events;
        ALTER TABLE analytics_events_new RENAME TO analytics_events;
      `);
    })();
    db.pragma("foreign_keys = ON");
  }

  // Map: an exact pin the owner drops; without one, the brand shows near its city's centre.
  if (!has("brands", "lat")) addCol("ALTER TABLE brands ADD COLUMN lat REAL");
  if (!has("brands", "lng")) addCol("ALTER TABLE brands ADD COLUMN lng REAL");

  // Leads: every message and every tap on WhatsApp, phone, website or maps, with a status the owner keeps.
  if (!has("users", "lead_alerts")) addCol("ALTER TABLE users ADD COLUMN lead_alerts TEXT NOT NULL DEFAULT 'all'");
  db.exec(`
    CREATE TABLE IF NOT EXISTS leads (
      id INTEGER PRIMARY KEY,
      brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('message','whatsapp','call','website','map','order','telegram','link','booking')),
      enquiry_id INTEGER REFERENCES enquiries(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','won','lost')),
      note TEXT NOT NULL DEFAULT '',
      visitor TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT
    );
    CREATE INDEX IF NOT EXISTS leads_brand ON leads(brand_id, created_at);
    CREATE INDEX IF NOT EXISTS leads_visitor ON leads(brand_id, kind, visitor, created_at);
  `);
  // Orders, bookings and taps on page buttons are leads too: keep what was ordered, and widen the kinds once.
  if (!has("leads", "detail")) addCol("ALTER TABLE leads ADD COLUMN detail TEXT NOT NULL DEFAULT ''");
  const ld = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'leads'").get() as { sql: string } | undefined;
  if (ld && !ld.sql.includes("'booking'")) {
    db.pragma("foreign_keys = OFF");
    db.transaction(() => {
      db.exec(`
        CREATE TABLE leads_new (
          id INTEGER PRIMARY KEY,
          brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
          kind TEXT NOT NULL CHECK (kind IN ('message','whatsapp','call','website','map','order','telegram','link','booking')),
          enquiry_id INTEGER REFERENCES enquiries(id) ON DELETE CASCADE,
          status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','won','lost')),
          note TEXT NOT NULL DEFAULT '',
          visitor TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT,
          detail TEXT NOT NULL DEFAULT ''
        );
        INSERT INTO leads_new (id, brand_id, kind, enquiry_id, status, note, visitor, created_at, updated_at, detail)
          SELECT id, brand_id, kind, enquiry_id, status, note, visitor, created_at, updated_at, detail FROM leads;
        DROP TABLE leads;
        ALTER TABLE leads_new RENAME TO leads;
        CREATE INDEX IF NOT EXISTS leads_brand ON leads(brand_id, created_at);
        CREATE INDEX IF NOT EXISTS leads_visitor ON leads(brand_id, kind, visitor, created_at);
      `);
    })();
    db.pragma("foreign_keys = ON");
  }

  // Catalog: real prices in a currency, a photo, availability and a group, so visitors can ask to order.
  if (!has("products_services", "price")) addCol("ALTER TABLE products_services ADD COLUMN price REAL");
  if (!has("products_services", "currency")) addCol("ALTER TABLE products_services ADD COLUMN currency TEXT NOT NULL DEFAULT ''");
  if (!has("products_services", "photo")) addCol("ALTER TABLE products_services ADD COLUMN photo TEXT");
  if (!has("products_services", "available")) addCol("ALTER TABLE products_services ADD COLUMN available INTEGER NOT NULL DEFAULT 1");
  if (!has("products_services", "grp")) addCol("ALTER TABLE products_services ADD COLUMN grp TEXT NOT NULL DEFAULT ''");
  if (!has("brands", "orders_on")) addCol("ALTER TABLE brands ADD COLUMN orders_on INTEGER NOT NULL DEFAULT 1");

  // Automatic translation: a memory of machine translations, keyed by a hash of the source text,
  // so the same words are never sent twice and a re-saved page keeps its translations.
  db.exec(`CREATE TABLE IF NOT EXISTS translations (
    src TEXT NOT NULL, lang TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (src, lang))`);
  db.exec(`CREATE TABLE IF NOT EXISTS ad_slots (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('search','category')),
    target TEXT NOT NULL,
    brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
    order_id INTEGER NOT NULL REFERENCES orders(id),
    lane INTEGER NOT NULL DEFAULT 0,
    starts_at TEXT NOT NULL, ends_at TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('held','active','cancelled')),
    views INTEGER NOT NULL DEFAULT 0, clicks INTEGER NOT NULL DEFAULT 0)`);
  db.exec("CREATE INDEX IF NOT EXISTS idx_ad_target ON ad_slots(kind, target, status, ends_at)");
  db.exec("CREATE INDEX IF NOT EXISTS idx_ad_brand ON ad_slots(brand_id)");
  // Weekly summary for owners: on by default, with a private link to switch it off.
  if (!has("users", "digest")) addCol("ALTER TABLE users ADD COLUMN digest TEXT NOT NULL DEFAULT 'weekly'");
  if (!has("users", "digest_sent_at")) addCol("ALTER TABLE users ADD COLUMN digest_sent_at TEXT");
  if (!has("users", "digest_token")) addCol("ALTER TABLE users ADD COLUMN digest_token TEXT");
  // Sales agents: people who sign up shops with their own code and earn a share of what those shops pay.
  if (!has("users", "agent_id")) addCol("ALTER TABLE users ADD COLUMN agent_id INTEGER");
  if (!has("users", "agent_at")) addCol("ALTER TABLE users ADD COLUMN agent_at TEXT");
  db.exec(`
    CREATE INDEX IF NOT EXISTS users_agent ON users(agent_id) WHERE agent_id IS NOT NULL;
    CREATE TABLE IF NOT EXISTS agents (
      user_id INTEGER PRIMARY KEY REFERENCES users(id),
      code TEXT NOT NULL UNIQUE,
      percent INTEGER CHECK (percent BETWEEN 1 AND 50),
      active INTEGER NOT NULL DEFAULT 1,
      created_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS agent_commissions (
      id INTEGER PRIMARY KEY,
      agent_id INTEGER NOT NULL REFERENCES agents(user_id),
      order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id),
      shop_id INTEGER NOT NULL REFERENCES users(id),
      sale_cents INTEGER NOT NULL,
      percent INTEGER NOT NULL,
      amount_cents INTEGER NOT NULL,
      reversed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS agent_commissions_agent ON agent_commissions(agent_id, id);
    CREATE INDEX IF NOT EXISTS agent_commissions_shop ON agent_commissions(shop_id);
    CREATE TABLE IF NOT EXISTS agent_payouts (
      id INTEGER PRIMARY KEY,
      agent_id INTEGER NOT NULL REFERENCES agents(user_id),
      amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
      note TEXT NOT NULL DEFAULT '',
      created_by INTEGER REFERENCES users(id),
      undone_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS agent_payouts_agent ON agent_payouts(agent_id);
  `);
  if (!has("brands", "auto_translate")) addCol("ALTER TABLE brands ADD COLUMN auto_translate INTEGER NOT NULL DEFAULT 1");

  // Free starter pages: an admin uploads a list of local businesses, each gets a page nobody owns yet (listing = 1),
  // and the real owner can claim it (listing = 2) or have it removed. 0 is a brand its owner made.
  if (!has("brands", "listing")) addCol("ALTER TABLE brands ADD COLUMN listing INTEGER NOT NULL DEFAULT 0");
  if (!has("brands", "listing_batch")) addCol("ALTER TABLE brands ADD COLUMN listing_batch INTEGER");
  if (!has("brands", "claimed_at")) addCol("ALTER TABLE brands ADD COLUMN claimed_at TEXT");
  db.exec(`
    CREATE INDEX IF NOT EXISTS brands_listing ON brands(listing, listing_batch);
    CREATE TABLE IF NOT EXISTS listing_batches (
      id INTEGER PRIMARY KEY,
      admin_id INTEGER NOT NULL REFERENCES users(id),
      source TEXT NOT NULL DEFAULT '',
      added INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS brand_claims (
      id INTEGER PRIMARY KEY,
      brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id),
      method TEXT NOT NULL CHECK (method IN ('email','review')),
      name TEXT NOT NULL DEFAULT '', role TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '',
      file TEXT, file_type TEXT,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','undone')),
      reason TEXT NOT NULL DEFAULT '',
      snapshot TEXT NOT NULL DEFAULT '{}',
      reviewer_id INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      decided_at TEXT
    );
    CREATE INDEX IF NOT EXISTS brand_claims_brand ON brand_claims(brand_id, id);
    CREATE INDEX IF NOT EXISTS brand_claims_status ON brand_claims(status);
    -- Six-digit codes sent to the address on the page, to claim it or to have it removed.
    CREATE TABLE IF NOT EXISTS listing_codes (
      brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
      purpose TEXT NOT NULL CHECK (purpose IN ('claim','remove')),
      user_id INTEGER NOT NULL DEFAULT 0,
      code_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      PRIMARY KEY (brand_id, purpose, user_id)
    );
    CREATE TABLE IF NOT EXISTS listing_removals (
      id INTEGER PRIMARY KEY,
      brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
      contact TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','kept')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    -- Businesses that asked not to be listed: only hashes, so a later upload skips them and nothing about them is kept.
    CREATE TABLE IF NOT EXISTS listing_blocks (key TEXT PRIMARY KEY, created_at TEXT NOT NULL DEFAULT (datetime('now')));
  `);

  // The page builder: a page's look and buttons, sections of many kinds, page plans, and campaign links.
  if (!has("brands", "page_design")) addCol("ALTER TABLE brands ADD COLUMN page_design TEXT NOT NULL DEFAULT '{}'");
  if (!has("brands", "pro_until")) addCol("ALTER TABLE brands ADD COLUMN pro_until TEXT");
  if (!has("brands", "plan_reminded")) addCol("ALTER TABLE brands ADD COLUMN plan_reminded TEXT");
  if (!has("brand_sections", "kind")) addCol("ALTER TABLE brand_sections ADD COLUMN kind TEXT NOT NULL DEFAULT 'text'");
  if (!has("brand_sections", "data")) addCol("ALTER TABLE brand_sections ADD COLUMN data TEXT NOT NULL DEFAULT '{}'");
  if (!has("brand_sections", "hidden")) addCol("ALTER TABLE brand_sections ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0");
  db.exec(`
    CREATE TABLE IF NOT EXISTS page_campaigns (
      id INTEGER PRIMARY KEY,
      brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      visits INTEGER NOT NULL DEFAULT 0,
      leads INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (brand_id, code)
    );
  `);

  // A new name, logo or link on a public page waits here until an admin has seen it (lib/changes.ts). `ok_links` holds
  // the page's checked links; NULL means the page hasn't been edited since it was checked.
  // Click has no callback for refunds made in its cabinet: the admin marks them done.
  if (!has("click_transactions", "returned_at")) addCol("ALTER TABLE click_transactions ADD COLUMN returned_at TEXT");
  if (!has("brands", "ok_links")) addCol("ALTER TABLE brands ADD COLUMN ok_links TEXT");
  db.exec(`
    CREATE TABLE IF NOT EXISTS brand_changes (
      id INTEGER PRIMARY KEY,
      brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id),
      data TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','withdrawn')),
      notes TEXT NOT NULL DEFAULT '',
      reviewer_id INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      decided_at TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS brand_changes_one ON brand_changes(brand_id) WHERE status = 'pending';
    CREATE INDEX IF NOT EXISTS brand_changes_brand ON brand_changes(brand_id, id);
    CREATE INDEX IF NOT EXISTS brand_changes_status ON brand_changes(status);
  `);

  // Free spots an admin gave away (no order), and the private links that pass a brand to its real owner.
  if (!has("placements", "free")) addCol("ALTER TABLE placements ADD COLUMN free INTEGER NOT NULL DEFAULT 0");
  if (!has("placements", "free_note")) addCol("ALTER TABLE placements ADD COLUMN free_note TEXT NOT NULL DEFAULT ''");
  if (!has("placements", "given_by")) addCol("ALTER TABLE placements ADD COLUMN given_by INTEGER");
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS placements_one_free ON placements(brand_id) WHERE free = 1 AND status = 'live';
    CREATE TABLE IF NOT EXISTS brand_handovers (
      token_hash TEXT PRIMARY KEY,
      brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
      from_user INTEGER NOT NULL REFERENCES users(id),
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS brand_handovers_brand ON brand_handovers(brand_id);
  `);

  // Page set-up done by an admin for an owner who doesn't want to do it alone (lib/setups.ts).
  if (!has("brands", "page_rev")) addCol("ALTER TABLE brands ADD COLUMN page_rev INTEGER NOT NULL DEFAULT 0");
  if (!has("brands", "profile_rev")) addCol("ALTER TABLE brands ADD COLUMN profile_rev INTEGER NOT NULL DEFAULT 0");
  db.exec(`
    CREATE TABLE IF NOT EXISTS page_setups (
      id INTEGER PRIMARY KEY,
      brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id),
      status TEXT NOT NULL CHECK (status IN ('asked','unpaid','todo','working','ready','done','cancelled')),
      price_cents INTEGER NOT NULL DEFAULT 0,
      order_id INTEGER REFERENCES orders(id),
      note TEXT NOT NULL DEFAULT '',
      contact TEXT NOT NULL DEFAULT '',
      admin_id INTEGER REFERENCES users(id),
      busy_at TEXT,
      ready_at TEXT,
      closed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE UNIQUE INDEX IF NOT EXISTS page_setups_one ON page_setups(brand_id) WHERE status NOT IN ('done','cancelled');
    CREATE INDEX IF NOT EXISTS page_setups_brand ON page_setups(brand_id, id);
    CREATE INDEX IF NOT EXISTS page_setups_status ON page_setups(status);
    CREATE TABLE IF NOT EXISTS page_setup_messages (
      id INTEGER PRIMARY KEY,
      setup_id INTEGER NOT NULL REFERENCES page_setups(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id),
      from_admin INTEGER NOT NULL DEFAULT 0,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS page_setup_messages_setup ON page_setup_messages(setup_id, id);
    CREATE TABLE IF NOT EXISTS page_setup_files (
      id INTEGER PRIMARY KEY,
      setup_id INTEGER NOT NULL REFERENCES page_setups(id) ON DELETE CASCADE,
      file TEXT NOT NULL,
      type TEXT NOT NULL,
      name TEXT NOT NULL DEFAULT '',
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS page_setup_files_setup ON page_setup_files(setup_id, id);
  `);

  // What went wrong with the site itself, and whether admins heard about it (lib/problems.ts).
  db.exec(`
    CREATE TABLE IF NOT EXISTS problems (
      id INTEGER PRIMARY KEY,
      key TEXT NOT NULL,
      kind TEXT NOT NULL,
      vars TEXT NOT NULL DEFAULT '{}',
      detail TEXT NOT NULL DEFAULT '',
      count INTEGER NOT NULL DEFAULT 1,
      first_at TEXT NOT NULL,
      last_at TEXT NOT NULL,
      next_at TEXT,
      told INTEGER NOT NULL DEFAULT 0,
      fixed_at TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS problems_open ON problems(key) WHERE fixed_at IS NULL;
  `);

  // Booking: customers pick a free time on the page and are reminded before it (lib/booking.ts). Times are UTC;
  // `tz` is the business's time zone when the booking was made.
  if (!has("brands", "booking")) addCol("ALTER TABLE brands ADD COLUMN booking TEXT NOT NULL DEFAULT '{}'");
  db.exec(`
    CREATE TABLE IF NOT EXISTS booking_services (
      id INTEGER PRIMARY KEY,
      brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      minutes INTEGER NOT NULL CHECK (minutes > 0),
      places INTEGER NOT NULL DEFAULT 1 CHECK (places > 0),
      price TEXT NOT NULL DEFAULT '',
      position INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS booking_services_brand ON booking_services(brand_id, position);
    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY,
      brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
      service_id INTEGER REFERENCES booking_services(id) ON DELETE SET NULL,
      service TEXT NOT NULL,
      minutes INTEGER NOT NULL,
      starts_at TEXT NOT NULL,
      ends_at TEXT NOT NULL,
      tz TEXT NOT NULL,
      name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      guests INTEGER,
      note TEXT NOT NULL DEFAULT '',
      lang TEXT NOT NULL DEFAULT 'uz',
      status TEXT NOT NULL CHECK (status IN ('pending','confirmed','declined','cancelled','done','missed')),
      cancelled_by TEXT CHECK (cancelled_by IN ('customer','owner')),
      by_owner INTEGER NOT NULL DEFAULT 0,
      token TEXT NOT NULL UNIQUE,
      telegram_chat_id TEXT,
      lead_id INTEGER REFERENCES leads(id) ON DELETE SET NULL,
      reminded_day TEXT,
      reminded_soon TEXT,
      remind_tries INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS bookings_brand ON bookings(brand_id, starts_at);
    CREATE INDEX IF NOT EXISTS bookings_status ON bookings(status, starts_at);
  `);

  // Coupons: an offer can hand out personal codes that the shop checks and marks as used (lib/coupons.ts).
  // `days` is how long one is good for after it is taken, `max_coupons` how many there are (NULL: no limit).
  if (!has("brand_offers", "coupon")) addCol("ALTER TABLE brand_offers ADD COLUMN coupon INTEGER NOT NULL DEFAULT 0");
  if (!has("brand_offers", "days")) addCol("ALTER TABLE brand_offers ADD COLUMN days INTEGER NOT NULL DEFAULT 14");
  if (!has("brand_offers", "max_coupons")) addCol("ALTER TABLE brand_offers ADD COLUMN max_coupons INTEGER");
  db.exec(`
    CREATE TABLE IF NOT EXISTS coupons (
      id INTEGER PRIMARY KEY,
      offer_id INTEGER NOT NULL REFERENCES brand_offers(id) ON DELETE CASCADE,
      brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
      code TEXT NOT NULL UNIQUE,
      device TEXT NOT NULL,
      valid_until TEXT NOT NULL,
      used_at TEXT,
      amount INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE UNIQUE INDEX IF NOT EXISTS coupons_one ON coupons(offer_id, device);
    CREATE INDEX IF NOT EXISTS coupons_brand ON coupons(brand_id, used_at);
    CREATE INDEX IF NOT EXISTS coupons_device ON coupons(device);
    -- The private link that turns any phone in the shop into a coupon scanner.
    CREATE TABLE IF NOT EXISTS coupon_tills (
      brand_id INTEGER PRIMARY KEY REFERENCES brands(id) ON DELETE CASCADE,
      key TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // People who follow a brand on Telegram and get its new offers (lib/followers.ts). `tell` = 1: the offer waits to be sent;
  // `news_id`: the message it went out in. `last_id` is how far that message got in the list of followers.
  if (!has("brand_offers", "tell")) addCol("ALTER TABLE brand_offers ADD COLUMN tell INTEGER NOT NULL DEFAULT 0");
  if (!has("brand_offers", "news_id")) addCol("ALTER TABLE brand_offers ADD COLUMN news_id INTEGER");
  db.exec(`
    CREATE TABLE IF NOT EXISTS brand_followers (
      id INTEGER PRIMARY KEY,
      brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
      chat_id TEXT NOT NULL,
      lang TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (brand_id, chat_id)
    );
    CREATE INDEX IF NOT EXISTS brand_followers_chat ON brand_followers(chat_id);
    CREATE INDEX IF NOT EXISTS brand_followers_order ON brand_followers(brand_id, id);
    CREATE INDEX IF NOT EXISTS brand_offers_tell ON brand_offers(brand_id) WHERE tell = 1;
    CREATE TABLE IF NOT EXISTS follower_news (
      id INTEGER PRIMARY KEY,
      brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
      last_id INTEGER NOT NULL DEFAULT 0,
      max_id INTEGER NOT NULL,
      sent INTEGER NOT NULL DEFAULT 0,
      tries INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      done_at TEXT
    );
    CREATE INDEX IF NOT EXISTS follower_news_brand ON follower_news(brand_id, created_at);
    CREATE INDEX IF NOT EXISTS follower_news_open ON follower_news(id) WHERE done_at IS NULL;
  `);

  // The AI assistant on a page (lib/assistant.ts): visitors' chats, and how many answers each page used in a month.
  if (!has("brands", "assistant")) addCol("ALTER TABLE brands ADD COLUMN assistant TEXT NOT NULL DEFAULT '{}'");
  db.exec(`
    CREATE TABLE IF NOT EXISTS assistant_chats (
      id INTEGER PRIMARY KEY,
      brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
      token TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS assistant_chats_brand ON assistant_chats(brand_id, id);
    CREATE TABLE IF NOT EXISTS assistant_messages (
      id INTEGER PRIMARY KEY,
      chat_id INTEGER NOT NULL REFERENCES assistant_chats(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK (role IN ('user','assistant')),
      body TEXT NOT NULL,
      missed INTEGER NOT NULL DEFAULT 0,
      handled INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS assistant_messages_chat ON assistant_messages(chat_id, id);
    CREATE TABLE IF NOT EXISTS assistant_usage (
      brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
      month TEXT NOT NULL,
      n INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (brand_id, month)
    );
  `);

  // Bank transfer: the invoice and contract of an order. Both sides' details are kept as they were when it was made (lib/bank.ts).
  db.exec(`
    CREATE TABLE IF NOT EXISTS bank_invoices (
      order_id INTEGER PRIMARY KEY REFERENCES orders(id),
      seller TEXT NOT NULL,
      buyer TEXT NOT NULL,
      brand TEXT NOT NULL,
      amount_uzs INTEGER NOT NULL,
      issued_on TEXT NOT NULL,
      due_on TEXT NOT NULL,
      doc_no TEXT NOT NULL DEFAULT '',
      paid_on TEXT,
      reminded INTEGER NOT NULL DEFAULT 0,
      returned_at TEXT,
      withdrawn_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS bank_invoices_due ON bank_invoices(due_on);
  `);

  // A page's own web address (lib/domains.ts). The paid time is on the brand, so changing the address doesn't touch it.
  if (!has("brands", "address_until")) addCol("ALTER TABLE brands ADD COLUMN address_until TEXT");
  if (!has("brands", "address_reminded")) addCol("ALTER TABLE brands ADD COLUMN address_reminded TEXT");
  db.exec(`
    CREATE TABLE IF NOT EXISTS brand_addresses (
      id INTEGER PRIMARY KEY,
      brand_id INTEGER REFERENCES brands(id) ON DELETE SET NULL,
      host TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','records','live','declined','removing')),
      token TEXT NOT NULL,
      cname TEXT NOT NULL DEFAULT '',
      txt_name TEXT NOT NULL DEFAULT '',
      txt_value TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      seen TEXT NOT NULL DEFAULT '{}',
      checked_at TEXT,
      down_since TEXT,
      down_told INTEGER NOT NULL DEFAULT 0,
      live_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE UNIQUE INDEX IF NOT EXISTS brand_addresses_host ON brand_addresses(host) WHERE status != 'declined';
    CREATE UNIQUE INDEX IF NOT EXISTS brand_addresses_brand ON brand_addresses(brand_id) WHERE status != 'removing';
  `);

  // Reports add up page visits over every brand; this keeps them from reading the counters of the wall.
  db.exec("CREATE INDEX IF NOT EXISTS analytics_visits ON analytics_events(day, brand_id, count) WHERE type = 'profile_view'");

  // Messages sent before leads existed become leads too, once.
  db.exec(`INSERT INTO leads (brand_id, kind, enquiry_id, status, created_at)
    SELECT e.brand_id, 'message', e.id, CASE WHEN e.read_at IS NULL THEN 'new' ELSE 'contacted' END, e.created_at FROM enquiries e
    WHERE NOT EXISTS (SELECT 1 FROM leads l WHERE l.enquiry_id = e.id)`);
}

type G = typeof globalThis & { __mbdb?: Database.Database };

function open(): Database.Database {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const db = new Database(path.join(DATA_DIR, "millionbrands.db"));
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  // SQLite's lower() only folds ASCII; search needs Cyrillic and Uzbek letters folded too.
  db.function("ulower", { deterministic: true }, (v: unknown) => (v == null ? null : String(v).toLowerCase()));
  db.exec(SCHEMA);
  migrate(db);
  const empty = (db.prepare("SELECT COUNT(*) n FROM users").get() as { n: number }).n === 0;
  if (empty) seedDatabase(db);
  ensureAdmin(db);
  return db;
}

/** One connection per server process (kept across hot reloads in dev). */
export function db(): Database.Database {
  const g = globalThis as G;
  if (!g.__mbdb) g.__mbdb = open();
  return g.__mbdb;
}

export function audit(actorId: number | null, action: string, entity: string, entityId: number | null, data: object = {}) {
  db()
    .prepare("INSERT INTO audit_log (actor_id, action, entity, entity_id, data) VALUES (?,?,?,?,?)")
    .run(actorId, action, entity, entityId, JSON.stringify(data));
}

export const today = () => siteDay();
