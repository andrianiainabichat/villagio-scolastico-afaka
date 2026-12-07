-- Photos de profil, suppression de comptes (conservation de l'historique)
ALTER TABLE users ADD COLUMN photo_updated_at TIMESTAMPTZ;

CREATE TABLE user_photos (
  user_id INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  mime VARCHAR(20) NOT NULL,
  data BYTEA NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Un compte supprimé qui a laissé des opérations est conservé (anonymisé, sans accès) pour garder l'historique.
ALTER TABLE users DROP CONSTRAINT users_status_check;
ALTER TABLE users ADD CONSTRAINT users_status_check CHECK (status IN ('pending','active','disabled','deleted'));
