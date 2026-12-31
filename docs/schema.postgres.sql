-- Million Brands: PostgreSQL schema for production.
-- Mirrors src/lib/db.ts (SQLite) table for table.

CREATE TABLE users (
  id BIGSERIAL PRIMARY KEY,
  email CITEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'advertiser' CHECK (role IN ('advertiser','admin')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE categories (slug TEXT PRIMARY KEY, name TEXT NOT NULL);

CREATE TABLE brands (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  tagline TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL REFERENCES categories(slug),
  country TEXT NOT NULL DEFAULT '', city TEXT NOT NULL DEFAULT '',
  website TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '',
  socials JSONB NOT NULL DEFAULT '{}',
  color TEXT NOT NULL DEFAULT '#1d4ed8',
  logo_file TEXT, logo_version INT NOT NULL DEFAULT 1,
  listing SMALLINT NOT NULL DEFAULT 0, listing_batch BIGINT, claimed_at TIMESTAMPTZ,  -- 0 made by its owner, 1 unclaimed starter page, 2 claimed
  verified BOOLEAN NOT NULL DEFAULT false, featured BOOLEAN NOT NULL DEFAULT false, rights_confirmed BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','live','hidden')),
  is_sample BOOLEAN NOT NULL DEFAULT false,
  search tsvector GENERATED ALWAYS AS (to_tsvector('simple', name || ' ' || tagline || ' ' || description || ' ' || city || ' ' || country)) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX brands_search ON brands USING GIN (search);
CREATE INDEX brands_category ON brands(category) WHERE status = 'live';

CREATE TABLE products_services (
  id BIGSERIAL PRIMARY KEY,
  brand_id BIGINT NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'product' CHECK (kind IN ('product','service')),
  name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', price_text TEXT NOT NULL DEFAULT '', position INT NOT NULL DEFAULT 0
);

CREATE TABLE placements (
  id BIGSERIAL PRIMARY KEY,
  brand_id BIGINT NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  x INT NOT NULL CHECK (x >= 0), y INT NOT NULL CHECK (y >= 0),
  w INT NOT NULL CHECK (w BETWEEN 1 AND 200), h INT NOT NULL CHECK (h BETWEEN 1 AND 200),
  CHECK (x + w <= 1000 AND y + h <= 1000),
  status TEXT NOT NULL CHECK (status IN ('reserved','in_review','live','rejected','expired','cancelled')),
  expires_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), published_at TIMESTAMPTZ,
  free BOOLEAN NOT NULL DEFAULT false, free_note TEXT NOT NULL DEFAULT '', given_by BIGINT  -- a spot an admin gave away: no order
);
CREATE UNIQUE INDEX placements_one_free ON placements(brand_id) WHERE free AND status = 'live';

-- Belt and braces: Postgres can also forbid overlapping active rectangles directly.
-- CREATE EXTENSION btree_gist;
-- ALTER TABLE placements ADD CONSTRAINT no_overlap EXCLUDE USING gist (
--   box(point(x, y), point(x + w - 0.5, y + h - 0.5)) WITH &&) WHERE (status IN ('reserved','in_review','live'));

-- One row per sold or held unit (sparse). The primary key makes double-selling impossible.
CREATE TABLE ad_units (
  unit INT PRIMARY KEY CHECK (unit BETWEEN 0 AND 999999),
  placement_id BIGINT NOT NULL REFERENCES placements(id) ON DELETE CASCADE
);

CREATE TABLE orders (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id),
  placement_id BIGINT NOT NULL REFERENCES placements(id),
  units INT NOT NULL, amount_cents BIGINT NOT NULL, currency CHAR(3) NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL CHECK (status IN ('pending','paid','refunded','cancelled','expired')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), paid_at TIMESTAMPTZ
);

CREATE TABLE payments (
  id BIGSERIAL PRIMARY KEY,
  order_id BIGINT NOT NULL REFERENCES orders(id),
  provider TEXT NOT NULL, provider_ref TEXT,
  amount_cents BIGINT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('created','succeeded','failed','refunded')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), refunded_at TIMESTAMPTZ,
  UNIQUE (provider, provider_ref)
);

CREATE TABLE analytics_events (
  brand_id BIGINT NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  day DATE NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('impression','wall_click','profile_view','website_click','contact_click')),
  count INT NOT NULL DEFAULT 0,
  PRIMARY KEY (brand_id, day, type)
);

CREATE TABLE subscriptions (  -- Phase 6: recurring premium (featured, category sponsor)
  id BIGSERIAL PRIMARY KEY,
  brand_id BIGINT NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  plan TEXT NOT NULL, status TEXT NOT NULL, current_period_end TIMESTAMPTZ, provider_ref TEXT
);

CREATE TABLE moderation_reviews (
  id BIGSERIAL PRIMARY KEY,
  placement_id BIGINT NOT NULL REFERENCES placements(id),
  reviewer_id BIGINT NOT NULL REFERENCES users(id),
  decision TEXT NOT NULL CHECK (decision IN ('approved','rejected')),
  notes TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE reports (
  id BIGSERIAL PRIMARY KEY, brand_id BIGINT NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  reason TEXT NOT NULL, details TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'open', created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE enquiries (
  id BIGSERIAL PRIMARY KEY, brand_id BIGINT NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  name TEXT NOT NULL, email TEXT NOT NULL, message TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE audit_log (
  id BIGSERIAL PRIMARY KEY, actor_id BIGINT, action TEXT NOT NULL, entity TEXT NOT NULL, entity_id BIGINT,
  data JSONB NOT NULL DEFAULT '{}', created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Free starter pages: uploads, claims, emailed codes, removal requests, and hashes of businesses not to list again
CREATE TABLE listing_batches (
  id BIGSERIAL PRIMARY KEY, admin_id BIGINT NOT NULL REFERENCES users(id),
  source TEXT NOT NULL DEFAULT '', added INT NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE brand_claims (
  id BIGSERIAL PRIMARY KEY, brand_id BIGINT NOT NULL REFERENCES brands(id) ON DELETE CASCADE, user_id BIGINT NOT NULL REFERENCES users(id),
  method TEXT NOT NULL CHECK (method IN ('email','review')),
  name TEXT NOT NULL DEFAULT '', role TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '',
  file TEXT, file_type TEXT, status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','undone')),
  reason TEXT NOT NULL DEFAULT '', snapshot JSONB NOT NULL DEFAULT '{}', reviewer_id BIGINT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), decided_at TIMESTAMPTZ
);

CREATE TABLE listing_codes (
  brand_id BIGINT NOT NULL REFERENCES brands(id) ON DELETE CASCADE, purpose TEXT NOT NULL CHECK (purpose IN ('claim','remove')),
  user_id BIGINT NOT NULL DEFAULT 0, code_hash TEXT NOT NULL, attempts INT NOT NULL DEFAULT 0, expires_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (brand_id, purpose, user_id)
);

CREATE TABLE listing_removals (
  id BIGSERIAL PRIMARY KEY, brand_id BIGINT NOT NULL REFERENCES brands(id) ON DELETE CASCADE, contact TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','kept')), created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE listing_blocks (key TEXT PRIMARY KEY, created_at TIMESTAMPTZ NOT NULL DEFAULT now());

-- The page builder: look and buttons of each page, its sections, page plans, and campaign links with their results
ALTER TABLE brands ADD COLUMN page_design JSONB NOT NULL DEFAULT '{}', ADD COLUMN plus_until TIMESTAMPTZ, ADD COLUMN pro_until TIMESTAMPTZ, ADD COLUMN plan_reminded TIMESTAMPTZ;

CREATE TABLE brand_sections (
  id BIGSERIAL PRIMARY KEY, brand_id BIGINT NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'text', title TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '',
  data JSONB NOT NULL DEFAULT '{}', hidden BOOLEAN NOT NULL DEFAULT false, position INT NOT NULL DEFAULT 0
);

CREATE TABLE page_campaigns (
  id BIGSERIAL PRIMARY KEY, brand_id BIGINT NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  code TEXT NOT NULL, name TEXT NOT NULL, visits INT NOT NULL DEFAULT 0, leads INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (brand_id, code)
);

-- New names, logos and links on public pages, waiting for an admin; ok_links holds a page's checked links
ALTER TABLE brands ADD COLUMN ok_links JSONB;

CREATE TABLE brand_changes (
  id BIGSERIAL PRIMARY KEY, brand_id BIGINT NOT NULL REFERENCES brands(id) ON DELETE CASCADE, user_id BIGINT NOT NULL REFERENCES users(id),
  data JSONB NOT NULL, version INT NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','withdrawn')),
  notes TEXT NOT NULL DEFAULT '', reviewer_id BIGINT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), decided_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX brand_changes_one ON brand_changes(brand_id) WHERE status = 'pending';
CREATE INDEX brand_changes_brand ON brand_changes(brand_id, id);
CREATE INDEX brand_changes_status ON brand_changes(status);

-- Private links that pass a brand an admin entered to its real owner
CREATE TABLE brand_handovers (
  token_hash TEXT PRIMARY KEY, brand_id BIGINT NOT NULL REFERENCES brands(id) ON DELETE CASCADE, from_user BIGINT NOT NULL REFERENCES users(id),
  expires_at TIMESTAMPTZ NOT NULL, used_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Sales agents: who signed up a shop, the commission each paid order earned, and money handed to agents
ALTER TABLE users ADD COLUMN agent_id BIGINT REFERENCES users(id), ADD COLUMN agent_at TIMESTAMPTZ;
CREATE INDEX users_agent ON users(agent_id) WHERE agent_id IS NOT NULL;

CREATE TABLE agents (
  user_id BIGINT PRIMARY KEY REFERENCES users(id), code TEXT NOT NULL UNIQUE, percent INT CHECK (percent BETWEEN 1 AND 50),
  active BOOLEAN NOT NULL DEFAULT true, created_by BIGINT REFERENCES users(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE agent_commissions (
  id BIGSERIAL PRIMARY KEY, agent_id BIGINT NOT NULL REFERENCES agents(user_id), order_id BIGINT NOT NULL UNIQUE REFERENCES orders(id),
  shop_id BIGINT NOT NULL REFERENCES users(id), sale_cents INT NOT NULL, percent INT NOT NULL, amount_cents INT NOT NULL,
  reversed_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX agent_commissions_agent ON agent_commissions(agent_id, id);
CREATE INDEX agent_commissions_shop ON agent_commissions(shop_id);

CREATE TABLE agent_payouts (
  id BIGSERIAL PRIMARY KEY, agent_id BIGINT NOT NULL REFERENCES agents(user_id), amount_cents INT NOT NULL CHECK (amount_cents > 0),
  note TEXT NOT NULL DEFAULT '', created_by BIGINT REFERENCES users(id), undone_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX agent_payouts_agent ON agent_payouts(agent_id);

-- Page set-up done by an admin for an owner; the *_rev columns stop two open editors overwriting each other
ALTER TABLE brands ADD COLUMN page_rev INT NOT NULL DEFAULT 0, ADD COLUMN profile_rev INT NOT NULL DEFAULT 0;

CREATE TABLE page_setups (
  id BIGSERIAL PRIMARY KEY, brand_id BIGINT NOT NULL REFERENCES brands(id) ON DELETE CASCADE, user_id BIGINT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('asked','unpaid','todo','working','ready','done','cancelled')),
  price_cents INT NOT NULL DEFAULT 0, order_id BIGINT REFERENCES orders(id), note TEXT NOT NULL DEFAULT '', contact TEXT NOT NULL DEFAULT '',
  admin_id BIGINT REFERENCES users(id), busy_at TIMESTAMPTZ, ready_at TIMESTAMPTZ, closed_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX page_setups_one ON page_setups(brand_id) WHERE status NOT IN ('done','cancelled');
CREATE INDEX page_setups_brand ON page_setups(brand_id, id);
CREATE INDEX page_setups_status ON page_setups(status);

CREATE TABLE page_setup_messages (
  id BIGSERIAL PRIMARY KEY, setup_id BIGINT NOT NULL REFERENCES page_setups(id) ON DELETE CASCADE, user_id BIGINT NOT NULL REFERENCES users(id),
  from_admin BOOLEAN NOT NULL DEFAULT false, body TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX page_setup_messages_setup ON page_setup_messages(setup_id, id);

CREATE TABLE page_setup_files (
  id BIGSERIAL PRIMARY KEY, setup_id BIGINT NOT NULL REFERENCES page_setups(id) ON DELETE CASCADE, file TEXT NOT NULL, type TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '', used BOOLEAN NOT NULL DEFAULT false, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX page_setup_files_setup ON page_setup_files(setup_id, id);

-- Booking: services with free times, the bookings customers make, and which reminders went out
ALTER TABLE brands ADD COLUMN booking JSONB NOT NULL DEFAULT '{}';
-- leads.kind also takes 'booking'

CREATE TABLE booking_services (
  id BIGSERIAL PRIMARY KEY, brand_id BIGINT NOT NULL REFERENCES brands(id) ON DELETE CASCADE, name TEXT NOT NULL,
  minutes INT NOT NULL CHECK (minutes > 0), places INT NOT NULL DEFAULT 1 CHECK (places > 0), price TEXT NOT NULL DEFAULT '', position INT NOT NULL DEFAULT 0
);
CREATE INDEX booking_services_brand ON booking_services(brand_id, position);

CREATE TABLE bookings (
  id BIGSERIAL PRIMARY KEY, brand_id BIGINT NOT NULL REFERENCES brands(id) ON DELETE CASCADE, service_id BIGINT REFERENCES booking_services(id) ON DELETE SET NULL,
  service TEXT NOT NULL, minutes INT NOT NULL, starts_at TIMESTAMPTZ NOT NULL, ends_at TIMESTAMPTZ NOT NULL, tz TEXT NOT NULL,
  name TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', guests INT, note TEXT NOT NULL DEFAULT '', lang TEXT NOT NULL DEFAULT 'uz',
  status TEXT NOT NULL CHECK (status IN ('pending','confirmed','declined','cancelled','done','missed')), cancelled_by TEXT CHECK (cancelled_by IN ('customer','owner')),
  by_owner BOOLEAN NOT NULL DEFAULT false, token TEXT NOT NULL UNIQUE, telegram_chat_id TEXT, lead_id BIGINT REFERENCES leads(id) ON DELETE SET NULL,
  reminded_day TIMESTAMPTZ, reminded_soon TIMESTAMPTZ, remind_tries INT NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX bookings_brand ON bookings(brand_id, starts_at);
CREATE INDEX bookings_status ON bookings(status, starts_at);

-- Bank transfer: the invoice and contract of an order; seller and buyer details as they were when it was made
CREATE TABLE bank_invoices (
  order_id BIGINT PRIMARY KEY REFERENCES orders(id), seller JSONB NOT NULL, buyer JSONB NOT NULL, brand TEXT NOT NULL,
  amount_uzs BIGINT NOT NULL, issued_on DATE NOT NULL, due_on DATE NOT NULL, doc_no TEXT NOT NULL DEFAULT '', paid_on DATE,
  reminded BOOLEAN NOT NULL DEFAULT false, returned_at TIMESTAMPTZ, withdrawn_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX bank_invoices_due ON bank_invoices(due_on);

-- Problems with the site itself, and whether admins heard about them
CREATE TABLE problems (
  id BIGSERIAL PRIMARY KEY, key TEXT NOT NULL, kind TEXT NOT NULL, vars JSONB NOT NULL DEFAULT '{}', detail TEXT NOT NULL DEFAULT '', count INT NOT NULL DEFAULT 1,
  first_at TIMESTAMPTZ NOT NULL, last_at TIMESTAMPTZ NOT NULL, next_at TIMESTAMPTZ, told BOOLEAN NOT NULL DEFAULT false, fixed_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX problems_open ON problems(key) WHERE fixed_at IS NULL;

-- The AI assistant on a page: visitors' chats (kept 90 days), questions the page didn't answer, and answers used per month
ALTER TABLE brands ADD COLUMN assistant JSONB NOT NULL DEFAULT '{}';
CREATE TABLE assistant_chats (
  id BIGSERIAL PRIMARY KEY, brand_id BIGINT NOT NULL REFERENCES brands(id) ON DELETE CASCADE, token TEXT NOT NULL UNIQUE, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX assistant_chats_brand ON assistant_chats(brand_id, id);
CREATE TABLE assistant_messages (
  id BIGSERIAL PRIMARY KEY, chat_id BIGINT NOT NULL REFERENCES assistant_chats(id) ON DELETE CASCADE, role TEXT NOT NULL CHECK (role IN ('user','assistant')),
  body TEXT NOT NULL, missed BOOLEAN NOT NULL DEFAULT false, handled BOOLEAN NOT NULL DEFAULT false, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX assistant_messages_chat ON assistant_messages(chat_id, id);
CREATE TABLE assistant_usage (
  brand_id BIGINT NOT NULL REFERENCES brands(id) ON DELETE CASCADE, month TEXT NOT NULL, n INT NOT NULL DEFAULT 0, PRIMARY KEY (brand_id, month)
);

-- A page's own web address. The paid time is on the brand, so changing the address doesn't touch it
ALTER TABLE brands ADD COLUMN address_until TIMESTAMPTZ;
ALTER TABLE brands ADD COLUMN address_reminded TIMESTAMPTZ;
CREATE TABLE brand_addresses (
  id BIGSERIAL PRIMARY KEY, brand_id BIGINT REFERENCES brands(id) ON DELETE SET NULL, host TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','records','live','declined','removing')), token TEXT NOT NULL,
  cname TEXT NOT NULL DEFAULT '', txt_name TEXT NOT NULL DEFAULT '', txt_value TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', seen JSONB NOT NULL DEFAULT '{}',
  checked_at TIMESTAMPTZ, down_since TIMESTAMPTZ, down_told BOOLEAN NOT NULL DEFAULT false, live_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX brand_addresses_host ON brand_addresses(host) WHERE status <> 'declined';
CREATE UNIQUE INDEX brand_addresses_brand ON brand_addresses(brand_id) WHERE status <> 'removing';
