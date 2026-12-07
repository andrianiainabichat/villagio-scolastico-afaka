# Déploiement de Villagio Scolastico AFAKA

Architecture : **Frontend React (Vercel)** → **Backend Express (hébergeur Node.js)** → **PostgreSQL distant**.
Aucune URL `localhost` ne doit apparaître en production : tout passe par des variables d'environnement.

## Étape 1 — PostgreSQL distant
Choisissez un hébergeur PostgreSQL (Neon, Supabase, Railway, Render, ElephantSQL-like…). Créez une base `afaka` et copiez l'URL de connexion :

```
postgresql://utilisateur:motdepasse@hote:5432/afaka
```
La plupart exigent SSL → `DB_SSL=true`. Ne placez jamais cette URL dans le frontend.

## Étape 2 — Backend (exemple : Render)
1. Poussez le dépôt sur GitHub. Sur Render : *New → Web Service* (ou *Blueprint* avec `render.yaml`).
2. Racine : `backend` · Build : `npm install` · Start : `npm start`.
3. Commande de migration/initialisation (Pre-Deploy ou à lancer une fois via le shell) : `npm run setup`
   (idempotent : applique les migrations, charge rôles/permissions/secteurs, crée l'administrateur s'il n'existe pas).
4. Variables d'environnement (voir `backend/.env.example`) :

| Variable | Valeur |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | URL de l'étape 1 |
| `DB_SSL` | `true` |
| `JWT_SECRET` | 48+ caractères aléatoires (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`) |
| `CORS_ORIGINS` | URL publique du frontend, ex. `https://afaka.vercel.app` (plusieurs : séparées par des virgules) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_USERNAME`, `ADMIN_FULL_NAME` | Premier administrateur |
| `TRUST_PROXY` | `1` |

5. Vérifiez : `https://<votre-api>/api/health` doit répondre `{"status":"ok"}`.

Autres hébergeurs Node.js (Railway, Fly.io, VPS…) : mêmes variables, même commande de démarrage (`npm start`), port lu dans `PORT`.

## Étape 3 — Frontend (Vercel)
1. *Add New Project* → importez le dépôt → **Root Directory : `frontend`** (preset Vite détecté).
2. Variable d'environnement : `VITE_API_URL=https://<url-publique-de-l-api>` (sans `/api` ni `/` final).
3. Déployez. `vercel.json` redirige toutes les routes vers `index.html` (navigation React).
4. Retournez au backend et ajoutez l'URL Vercel exacte dans `CORS_ORIGINS`, puis redéployez/redémarrez l'API.

## Étape 4 — Vérification après déploiement
- Ouvrir le frontend → page de connexion → se connecter avec l'administrateur.
- Créer un produit, enregistrer une entrée puis une sortie, tester un export Excel.
- Vérifier le journal (*Paramètres & journal*) : les opérations y apparaissent.

## Limites des offres gratuites (à vérifier chez chaque hébergeur, elles évoluent)
- **Hébergement backend gratuit** : mise en veille après une période d'inactivité (premier appel lent, parfois ~30 s à 1 min) et ressources limitées.
- **PostgreSQL gratuit** : stockage plafonné, parfois mise en pause ou suppression des bases inactives, nombre de connexions limité (le pool est réglé à 10), sauvegardes limitées voire absentes → **exportez régulièrement vos données** (Excel) ou activez des sauvegardes.
- **Vercel (offre gratuite)** : prévue pour des usages non commerciaux et plafonnée en bande passante/builds ; lisez ses conditions actuelles pour votre usage.
- Aucun service d'IA, d'email ou de stockage de fichiers n'est requis : les fichiers importés sont traités en mémoire et ne sont pas conservés.

## Sécurité en production
- Utilisez un `JWT_SECRET` unique et long ; ne le réutilisez pas entre environnements.
- Changez le mot de passe administrateur après la première connexion (icône clé, en haut à droite).
- N'activez jamais `seed:demo` en production (il refuse de s'exécuter sans `FORCE_DEMO=true`).
- Sauvegardez la base avant toute mise à jour contenant une nouvelle migration (`npm run migrate`).

## Mises à jour
Les migrations sont dans `backend/src/db/migrations/` (fichiers `NNN_nom.sql`, appliqués dans l'ordre, une seule fois). Ajoutez un nouveau fichier plutôt que de modifier un fichier existant, puis lancez `npm run migrate`. Les données existantes ne sont jamais supprimées automatiquement.
