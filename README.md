# Villagio Scolastico AFAKA — Gestion des stocks du Village Scolaire AFAKA

Application web complète pour gérer, analyser et prévoir les stocks de trois secteurs
(**Infirmerie, Cantine, Grossiste**) dans un seul système.

- **Sans IA payante, sans abonnement** : l'importation, les prévisions et l'assistant reposent sur des règles et des calculs statistiques simples.
- **Frontend** : React + Vite + Tailwind CSS + Recharts + Lucide (thème clair/sombre inspiré de GanttProject).
- **Backend** : Node.js + Express, JWT + bcrypt, requêtes SQL paramétrées.
- **Base de données** : PostgreSQL (transactions, clés étrangères, contraintes).

```
villagio-scolastico-afaka/
├── backend/    API Express, migrations SQL, seed, tests
├── frontend/   Application React (Vite)
├── docs/       DEPLOIEMENT.md (pas à pas)
└── render.yaml Blueprint optionnel pour Render
```

## 1. Fonctionnalités

| Domaine | Contenu |
|---|---|
| Rôles | **Administrateur** (tout), **Consultant** (lecture seule, sur demande validée), **Gestionnaire de stock** (produits, mouvements, fournisseurs, transferts, ajustements, import, rapports : tous les secteurs), **Responsable de secteur** (les mêmes tâches que le gestionnaire, limitées à **son** secteur ; fournisseurs et catégories en lecture seule). Permissions vérifiées **côté serveur**. |
| Tableau de bord | KPI réels (produits, stock faible, ruptures, quantité), dernières entrées/sorties, stock par secteur, plus consommés, évolution des mouvements, alertes ; filtres secteur et période. |
| Produits | Création, modification, désactivation, recherche, filtres, unité, seuil d'alerte, historique, **anti-doublons** (nom normalisé sans accents/casse/ponctuation + référence unique). |
| Stocks | Entrées (fournisseur), sorties (motif, jamais au-delà du disponible), **transferts** (1 sortie + 1 entrée atomiques), **ajustements** avec justification obligatoire. |
| Alertes | Rupture, stock faible, réapprovisionnement (stock bas ou autonomie ≤ délai de réappro), recalculées à chaque mouvement. |
| Importation | Excel/CSV/PDF texte, reconnaissance des colonnes, correction manuelle, détection nouveaux/existants/doublons/erreurs, prévisualisation, validation, rapport, historique. |
| Analyses | Consommation journalière/mensuelle, tendances, produits en hausse, besoins futurs, dates d'épuisement/réappro, comparaison de périodes, anomalies. **Avertissement** si l'historique est insuffisant (aucune prévision inventée). |
| Assistant | Bulle flottante **en bas à droite** (disponible sur toutes les pages). Comprend les reformulations, les fautes légères, les secteurs, produits, périodes (« ce mois-ci », « 30 derniers jours », « en novembre ») et les suites de conversation (« et à la cantine ? »). Répond sur les stocks (ruptures, alertes, consommation, prévisions, historique, fournisseurs, comparaisons) **et** explique l'utilisation de l'application. Données lues dans PostgreSQL selon vos droits ; il ne modifie jamais les stocks. |
| Archives annuelles | Page **Archives annuelles** : à chaque nouvelle année, l'administrateur clôture l'année écoulée. Ses opérations (entrées, sorties, transferts, ajustements, importations) sont archivées et quittent les listes courantes (historique, importations), le **stock actuel est conservé** comme stock d'ouverture (aucun doublon, rien n'est remis à zéro) et une **photographie du stock au 31/12** est enregistrée. Archives consultables en lecture seule, exportables (Excel/PDF), annulables tant qu'aucune année plus récente n'est clôturée. Un bandeau rappelle à l'administrateur les années à clôturer. |
| Profils et traçabilité | Chaque personne (administrateur compris) peut ajouter sa **photo de profil** (*Mon compte*, recadrée et stockée en base). Photo + nom apparaissent dans l'historique, les derniers mouvements, l'historique des produits et le journal d'audit. Dans *Utilisateurs*, l'icône **activité** résume les opérations et connexions d'une personne. La **suppression d'un compte** efface le compte s'il n'a rien fait ; sinon il est conservé anonymisé et sans accès pour garder l'historique. |
| Suppressions | Fournisseurs (les entrées passées sont conservées) ; lignes d'historique (entrées, sorties, transferts, ajustements, importations) par l'**administrateur** uniquement, avec confirmation et trace dans le journal d'audit. La suppression retire la ligne d'historique mais **ne recalcule pas** le stock actuel. |
| Alertes | Pastille chiffrée sur la cloche et dans le menu (nombre de produits en alerte), détail rupture / faible / réapprovisionnement. |
| Rapports | Historique filtrable (date, produit, secteur, type, utilisateur) ; export **PDF et Excel** (historique et état des stocks). |
| Sécurité | JWT, bcrypt (12 tours), Helmet, CORS en liste blanche, limitation de débit, validation serveur, fichiers contrôlés (extension + signature, 5 Mo, jamais écrits sur disque), neutralisation des formules dans les exports, journal d'audit. |

## 2. Installation locale

**Prérequis** : Node.js ≥ 18, PostgreSQL ≥ 13 (local ou distant).

```bash
# 1) Base de données (exemple local)
createdb afaka

# 2) Backend
cd backend
cp .env.example .env        # puis éditez DATABASE_URL, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD
                            # en local : NODE_ENV=development, DB_SSL=false, CORS_ORIGINS=http://localhost:5173
npm install
npm run setup               # = migrations + rôles/permissions + secteurs + catégories + compte admin
npm run seed:demo           # (facultatif) produits et 90 jours de mouvements pour tester les prévisions
npm run dev                 # API sur le port 4000

# 3) Frontend (autre terminal)
cd frontend
npm install
npm run dev                 # http://localhost:5173 (le proxy Vite redirige /api vers l'API)
```

Connectez-vous avec l'email/mot de passe définis dans `ADMIN_EMAIL` / `ADMIN_PASSWORD`.
**Aucun mot de passe par défaut n'existe** : il faut en définir un pour créer le premier administrateur.

### Connexion : deux accès
La page de connexion propose deux onglets côte à côte :
- **Utilisateur** : Gestionnaire de stock, Responsable de secteur ou Consultant ;
- **Administrateur** : accès complet.
Un compte ne peut se connecter que par son onglet (message explicite sinon). Le lien « S'inscrire » n'apparaît que sous l'onglet Utilisateur.

**Mot de passe administrateur oublié** (personne d'autre ne peut le réinitialiser) : sur le serveur, dans `backend`, lancez
`npm run admin:reset -- admin@exemple.org NouveauMotDePasse1` (ou renseignez `ADMIN_EMAIL` / `ADMIN_PASSWORD` dans `.env` puis `npm run admin:reset`).

### Accès, comptes et mots de passe (application à accès contrôlé)
L'application est destinée au **Responsable de secteur** et au **Gestionnaire de stock**, dont les comptes sont **créés par l'administrateur** (menu *Utilisateurs → Nouvel utilisateur*). Personne d'autre n'a accès.
- **Consultants** : une personne extérieure qui veut « voir l'application de près » peut envoyer une **demande d'accès** (lien *S'inscrire* sur la page de connexion, avec un motif). Son compte est **inactif** (« En attente ») tant que l'administrateur ne l'a pas validé (*Utilisateurs → Valider…*). Rôle par défaut : **Consultant = lecture seule** ; l'administrateur peut lui donner un autre rôle à la validation.
- L'administrateur peut **fermer les demandes d'inscription** (*Paramètres & journal* → décocher « Autoriser les demandes d'inscription ») : le lien disparaît de la page de connexion.
- **Mot de passe oublié** : l'utilisateur saisit son identifiant sur la page de connexion ; l'administrateur voit la demande (pastille sur *Utilisateurs* et bandeau du tableau de bord) et génère un **mot de passe temporaire** (icône clé). À sa prochaine connexion, l'utilisateur est **obligé** d'en choisir un nouveau (le serveur bloque tout le reste d'ici là). Aucun email n'est envoyé : aucun service externe.
- **Mon compte** (icône en haut à droite) : tout utilisateur validé peut modifier son nom, son email et son mot de passe.

## 3. Importation intelligente (mode d'emploi)

1. **Fichier** : .xlsx, .csv (séparateur `;` `,` tabulation ou `|` détecté) ou .pdf contenant du texte.
2. **Colonnes** : reconnues par synonymes (ex. *Désignation*, *Article*, *Nom produit* → nom du produit ; *Qté*, *Quantité*, *Stock* → quantité). Corrigez via les listes déroulantes.
3. Choisissez le **secteur** et la **nature des quantités** : *aucun mouvement* (produits seulement), *entrées* ou *sorties*. Une colonne « type de mouvement » (entrée/sortie) prime sur ce choix ; une valeur ambiguë est rejetée.
4. **Vérification** : chaque ligne est classée *Nouveau / Existant / Doublon / Erreur* avec ses messages ; décochez ce que vous ne voulez pas importer.
5. **Validation** → enregistrement dans une transaction unique → **rapport** (analysées, existantes, nouvelles, créées, mouvements, ignorées, erreurs).

Règles de sécurité des données : aucune donnée ambiguë n'est enregistrée ; les doublons ne sont jamais créés ; un fichier déjà importé demande une confirmation explicite ; les PDF exigent une relecture cochée ; les **PDF scannés (OCR) sont refusés** avec un message clair (utilisez Excel/CSV).

## 4. Tests

```bash
cd backend
npm test                                  # tests unitaires (sans base) : normalisation, colonnes, prévisions...
TEST_DATABASE_URL=postgresql://user:pass@host/afaka_test npm test   # + tests d'intégration API
```
⚠️ Les tests d'intégration **créent des données** : utilisez une base **vide dédiée aux tests**, jamais la base de production.

Ils couvrent : connexion/déconnexion, rôles et permissions, inscription/validation, création et doublons de produits, entrées, sorties (refus au-delà du stock), alertes, transferts, ajustements, historiques, import CSV (doublons, erreurs, fichier dangereux), analyses/assistant, exports PDF/Excel.

## 5. Déploiement

Voir **[docs/DEPLOIEMENT.md](docs/DEPLOIEMENT.md)** : déploiement 100 % Vercel (API en fonction serverless + site) avec une base PostgreSQL distante (Neon), variables d'environnement, CORS, limites des offres gratuites. Un hébergeur Node classique reste possible.

Résumé :
1. Créez une base PostgreSQL distante et copiez son `DATABASE_URL`.
2. Créez les tables depuis votre PC (`npm run setup` avec l'adresse de la base), puis déployez `backend/` sur Vercel (Root Directory `backend`) avec les variables de `backend/.env.example`.
3. Déployez `frontend/` sur Vercel avec `VITE_API_URL=https://<url-publique-de-l-api>` puis ajoutez l'URL Vercel dans `CORS_ORIGINS` du backend.

## 6. Mise à jour d'une installation existante
Après avoir remplacé le code, relancez simplement `npm run setup` (migrations 002 archives, 003 contrôle d'accès et rôle Consultant, 004 photos de profil et suppression de comptes) dans `backend/` : il applique la migration `002_archives.sql` (nouvelles colonnes et tables d'archives) et met à jour les permissions (archives, suppression d'historique). Vos données ne sont pas touchées. Puis redémarrez l'API.

## 7. Notes techniques

- `bcryptjs` (implémentation JavaScript de bcrypt, mêmes hachages) est utilisé à la place du module natif afin d'éviter les erreurs de compilation sur les hébergeurs gratuits.
- Les stocks sont **par secteur** (`stocks`), les produits sont partagés (un même produit peut exister dans plusieurs secteurs, d'où les transferts).
- Chaque mouvement verrouille la ligne de stock (`SELECT … FOR UPDATE`) : pas de stock négatif, même en cas d'opérations simultanées (contrainte `CHECK (quantity >= 0)` en dernier rempart).
- Les paramètres de prévision (fenêtre, horizon, délai de réappro, seuils) sont modifiables par l'administrateur.
- Le jeton JWT est conservé dans le navigateur (`localStorage` si « Se souvenir de moi », sinon `sessionStorage`).
