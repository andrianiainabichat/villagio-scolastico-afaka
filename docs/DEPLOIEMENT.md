# Déploiement de VSA Inventory — 100 % Vercel

Architecture : **deux projets Vercel** créés depuis le même dépôt GitHub + **une base PostgreSQL distante**.

| Élément | Où | Dossier du dépôt |
|---|---|---|
| Base de données | Neon (ou Supabase) | — |
| API (Express) | Vercel, fonction serverless | `backend` |
| Site (React) | Vercel | `frontend` |

Avantage par rapport aux hébergeurs « gratuits qui s'endorment » : pas de serveur qui dort plusieurs dizaines de secondes ; l'API démarre en général en environ une seconde.

## Étape 1 — Base PostgreSQL (Neon)
1. Créez un compte sur https://neon.tech, puis un projet (région la plus proche de vos utilisateurs).
2. Dans *Connect*, copiez **deux** adresses :
   - **Direct** (sans « pooler ») → pour créer les tables depuis votre PC ;
   - **Pooled** (avec `-pooler` dans le nom d'hôte) → pour Vercel.
   Elles ressemblent à `postgresql://utilisateur:motdepasse@ep-xxx.neon.tech/neondb?sslmode=require`.

## Étape 2 — Créer les tables et l'administrateur (depuis votre PC)
Dans PowerShell, dossier `backend` (les variables ne durent que le temps de la fenêtre ; rien n'est écrit sur disque) :
```powershell
$env:NODE_ENV="development"
$env:DATABASE_URL="ADRESSE_DIRECTE_NEON"
$env:DB_SSL="true"
$env:JWT_SECRET="une-phrase-quelconque-d-au-moins-32-caracteres-0123456789"
$env:ADMIN_EMAIL="admin@votre-domaine.org"
$env:ADMIN_USERNAME="admin"
$env:ADMIN_PASSWORD="UnMotDePasseSolide2026"
$env:ADMIN_FULL_NAME="Administrateur"
npm run setup
```
Vous devez voir les migrations « appliquée(s) » puis « Administrateur créé ». Les variables définies ainsi priment sur votre fichier `.env` local.
À refaire (avec `npm run setup`) à chaque fois qu'une nouvelle migration est ajoutée au projet.

## Étape 3 — Projet Vercel « API »
1. https://vercel.com → *Add New → Project* → importez le dépôt GitHub.
2. **Root Directory : `backend`**. Framework Preset : *Other*. Laissez Build/Output vides.
3. *Environment Variables* :

| Variable | Valeur |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | adresse **Pooled** de Neon |
| `DB_SSL` | `true` |
| `JWT_SECRET` | 48+ caractères aléatoires (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`) |
| `CORS_ORIGINS` | l'adresse du site (étape 4) ; au premier déploiement, mettez provisoirement `https://exemple.vercel.app` |
| `TRUST_PROXY` | `1` |
| `APP_TIMEZONE` | `Indian/Antananarivo` (ou votre fuseau) |
| `MAX_UPLOAD_MB` | `4` |
| `DB_POOL_MAX` | `3` |

   Ne mettez **pas** `ADMIN_PASSWORD` sur Vercel : il ne sert qu'à l'étape 2.
4. *Deploy*, puis ouvrez `https://VOTRE-API.vercel.app/api/health` : réponse attendue `{"status":"ok"}`.

## Étape 4 — Projet Vercel « Site »
1. *Add New → Project* → même dépôt.
2. **Root Directory : `frontend`** (Framework : Vite, détecté automatiquement).
3. Variable : `VITE_API_URL` = `https://VOTRE-API.vercel.app` (sans `/api`, sans `/` final).
4. *Deploy*.

## Étape 5 — Relier les deux
Dans le projet **API** → *Settings → Environment Variables* : mettez `CORS_ORIGINS` = l'adresse exacte du site (ex. `https://vsa-inventory.vercel.app`, sans `/` final ; plusieurs adresses possibles, séparées par des virgules), puis *Deployments → … → Redeploy*.

## Étape 6 — Vérifier
Connexion (onglet Administrateur) → créer un produit → entrée de stock → sortie → export Excel → import d'un petit CSV.

## Mises à jour
Chaque `git push` sur `main` redéploie automatiquement les deux projets. Si une migration a été ajoutée : relancez l'étape 2.

## Particularités de Vercel à connaître
- **Taille d'un envoi : environ 4,5 Mo** (import de fichiers). C'est pourquoi la limite est réglée à 4 Mo.
- **Durée d'une requête limitée** (réglée à 30 s) : un import de plusieurs milliers de lignes est possible, pas des dizaines de milliers.
- **Pas de disque permanent** : l'application n'écrit rien sur disque (photos et données sont en base).
- **Limite de connexions** : utilisez toujours l'adresse *Pooled* sur Vercel.
- **Limitation de débit** (anti-force brute) : elle s'applique par instance du serveur ; elle reste utile mais n'est pas un compteur global.
- **Fuseau horaire** : Vercel impose l'heure UTC ; l'application utilise `APP_TIMEZONE` pour la date du jour et le passage à la nouvelle année.
- **Offres gratuites** : les conditions changent. L'offre *Hobby* de Vercel est destinée à un usage personnel non commercial ; vérifiez qu'elle convient à votre situation. Neon met la base en veille après une courte inactivité (le réveil prend environ une seconde) et plafonne le stockage. **Faites des sauvegardes** (exports Excel, archives annuelles).

## Sécurité
- `JWT_SECRET` unique et long ; mot de passe administrateur solide, changé après la première connexion.
- Jamais de `.env` dans GitHub (déjà exclu par `.gitignore`).
- Changez tout mot de passe de base de données qui aurait été partagé dans un message.
- Mot de passe administrateur oublié : relancez `npm run admin:reset -- email NouveauMdp1` depuis votre PC avec les variables `DATABASE_URL` et `DB_SSL` de l'étape 2.

## Alternative : hébergeur Node classique
Si vous préférez un serveur permanent (Render, Railway, VPS) : mêmes variables, build `npm install`, démarrage `npm start`, commande `npm run setup` avant le démarrage. Voir `render.yaml`.
