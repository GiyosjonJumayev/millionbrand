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

-- Private links that pass a brand an admin entered to its real owner
CREATE TABLE brand_handovers (
  token_hash TEXT PRIMARY KEY, brand_id BIGINT NOT NULL REFERENCES brands(id) ON DELETE CASCADE, from_user BIGINT NOT NULL REFERENCES users(id),
  expires_at TIMESTAMPTZ NOT NULL, used_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
