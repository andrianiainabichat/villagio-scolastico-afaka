-- Accès contrôlé par l'administrateur : motif d'inscription, demandes de mot de passe oublié,
-- changement de mot de passe obligatoire après réinitialisation.
ALTER TABLE users ADD COLUMN registration_note TEXT;
ALTER TABLE users ADD COLUMN reset_requested_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN must_change_password BOOLEAN NOT NULL DEFAULT false;
