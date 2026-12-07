-- Villagio Scolastico AFAKA - schéma initial

CREATE TABLE roles (
  id SERIAL PRIMARY KEY,
  code VARCHAR(30) NOT NULL UNIQUE,
  label VARCHAR(80) NOT NULL
);

CREATE TABLE permissions (
  id SERIAL PRIMARY KEY,
  code VARCHAR(50) NOT NULL UNIQUE,
  label TEXT NOT NULL
);

CREATE TABLE role_permissions (
  role_id INT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id INT NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE sectors (
  id SERIAL PRIMARY KEY,
  code VARCHAR(30) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL UNIQUE,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  username VARCHAR(40) NOT NULL,
  email VARCHAR(160) NOT NULL,
  password_hash TEXT NOT NULL,
  role_id INT NOT NULL REFERENCES roles(id),
  sector_id INT REFERENCES sectors(id),
  status VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','disabled')),
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_username_uq ON users (lower(username));
CREATE UNIQUE INDEX users_email_uq ON users (lower(email));

CREATE TABLE categories (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  normalized_name VARCHAR(100) NOT NULL UNIQUE,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE suppliers (
  id SERIAL PRIMARY KEY,
  name VARCHAR(140) NOT NULL,
  normalized_name VARCHAR(140) NOT NULL UNIQUE,
  contact_name VARCHAR(120),
  phone VARCHAR(40),
  email VARCHAR(160),
  address TEXT,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE products (
  id SERIAL PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  normalized_name VARCHAR(160) NOT NULL UNIQUE,
  reference VARCHAR(60),
  category_id INT REFERENCES categories(id) ON DELETE SET NULL,
  unit VARCHAR(30) NOT NULL DEFAULT 'unité',
  min_threshold NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (min_threshold >= 0),
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX products_reference_uq ON products (lower(reference)) WHERE reference IS NOT NULL AND reference <> '';
CREATE INDEX products_category_idx ON products (category_id);

CREATE TABLE stocks (
  id SERIAL PRIMARY KEY,
  product_id INT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  sector_id INT NOT NULL REFERENCES sectors(id),
  quantity NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (product_id, sector_id)
);
CREATE INDEX stocks_sector_idx ON stocks (sector_id);

CREATE TABLE stock_transfers (
  id SERIAL PRIMARY KEY,
  product_id INT NOT NULL REFERENCES products(id),
  from_sector_id INT NOT NULL REFERENCES sectors(id),
  to_sector_id INT NOT NULL REFERENCES sectors(id),
  quantity NUMERIC(14,3) NOT NULL CHECK (quantity > 0),
  transfer_date DATE NOT NULL DEFAULT CURRENT_DATE,
  user_id INT NOT NULL REFERENCES users(id),
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (from_sector_id <> to_sector_id)
);

CREATE TABLE import_history (
  id SERIAL PRIMARY KEY,
  filename VARCHAR(255) NOT NULL,
  file_type VARCHAR(10) NOT NULL,
  file_hash VARCHAR(64),
  sector_id INT REFERENCES sectors(id),
  user_id INT NOT NULL REFERENCES users(id),
  status VARCHAR(12) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','completed','cancelled','failed')),
  movement_nature VARCHAR(10),
  mapping JSONB,
  payload JSONB,
  report JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);

CREATE TABLE stock_movements (
  id SERIAL PRIMARY KEY,
  movement_type VARCHAR(12) NOT NULL CHECK (movement_type IN ('entry','exit','transfer_in','transfer_out','adjustment')),
  product_id INT NOT NULL REFERENCES products(id),
  sector_id INT NOT NULL REFERENCES sectors(id),
  quantity NUMERIC(14,3) NOT NULL CHECK (quantity > 0),
  delta NUMERIC(14,3) NOT NULL,
  quantity_after NUMERIC(14,3) NOT NULL CHECK (quantity_after >= 0),
  supplier_id INT REFERENCES suppliers(id) ON DELETE SET NULL,
  user_id INT NOT NULL REFERENCES users(id),
  reason TEXT,
  comment TEXT,
  movement_date DATE NOT NULL DEFAULT CURRENT_DATE,
  transfer_id INT REFERENCES stock_transfers(id),
  import_id INT REFERENCES import_history(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX movements_product_idx ON stock_movements (product_id, sector_id, movement_date);
CREATE INDEX movements_date_idx ON stock_movements (movement_date);
CREATE INDEX movements_type_idx ON stock_movements (movement_type);

CREATE TABLE alerts (
  id SERIAL PRIMARY KEY,
  product_id INT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  sector_id INT NOT NULL REFERENCES sectors(id),
  alert_type VARCHAR(12) NOT NULL CHECK (alert_type IN ('out_of_stock','low_stock','reorder')),
  status VARCHAR(10) NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
  message TEXT NOT NULL,
  quantity_at_alert NUMERIC(14,3),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX alerts_open_uq ON alerts (product_id, sector_id, alert_type) WHERE status = 'open';

CREATE TABLE settings (
  key VARCHAR(60) PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE audit_log (
  id BIGSERIAL PRIMARY KEY,
  user_id INT REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(60) NOT NULL,
  entity VARCHAR(40),
  entity_id VARCHAR(40),
  details JSONB,
  ip VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX audit_created_idx ON audit_log (created_at DESC);
