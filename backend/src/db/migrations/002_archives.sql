-- Archives annuelles : les opérations d'une année terminée sont "clôturées" (archive_year renseigné),
-- sorties des listes courantes mais conservées, consultables et exportables.
ALTER TABLE stock_movements ADD COLUMN archive_year INT;
ALTER TABLE stock_transfers ADD COLUMN archive_year INT;
ALTER TABLE import_history ADD COLUMN archive_year INT;
CREATE INDEX movements_archive_idx ON stock_movements (archive_year);
CREATE INDEX transfers_archive_idx ON stock_transfers (archive_year);
CREATE INDEX imports_archive_idx ON import_history (archive_year);

CREATE TABLE year_closings (
  year INT PRIMARY KEY,
  closed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_by INT REFERENCES users(id) ON DELETE SET NULL,
  note TEXT,
  totals JSONB NOT NULL
);

-- Photographie du stock au 31 décembre de l'année clôturée (= stock d'ouverture de l'année suivante)
CREATE TABLE stock_snapshots (
  id SERIAL PRIMARY KEY,
  year INT NOT NULL REFERENCES year_closings(year) ON DELETE CASCADE,
  product_id INT REFERENCES products(id) ON DELETE SET NULL,
  product_name VARCHAR(160) NOT NULL,
  unit VARCHAR(30) NOT NULL,
  category_name VARCHAR(100),
  sector_id INT REFERENCES sectors(id) ON DELETE SET NULL,
  sector_name VARCHAR(100) NOT NULL,
  quantity NUMERIC(14,3) NOT NULL
);
CREATE INDEX snapshots_year_idx ON stock_snapshots (year);
