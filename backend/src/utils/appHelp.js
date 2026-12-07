// Base d'aide intégrée : réponses fiables sur l'utilisation de l'application (aucune IA externe).
import { hasWord, isStop, tokenize } from './nlu.js';

export const TOPICS = [
  {
    id: 'about', keywords: ['application', 'afaka', 'villagio', 'scolastico', 'presentation', 'a quoi sert l application', 'a quoi ca sert', 'logiciel'],
    title: 'À propos de l’application', link: '/',
    answer: "Villagio Scolastico AFAKA centralise la gestion des stocks du Village Scolaire AFAKA pour trois secteurs : Infirmerie, Cantine et Grossiste. Chaque secteur a ses propres quantités ; les produits, fournisseurs et catégories sont communs.\n\nVous pouvez : suivre les stocks et les alertes, enregistrer entrées/sorties/transferts/ajustements, importer des fichiers Excel/CSV/PDF, analyser la consommation et prévoir les ruptures, exporter des rapports et archiver chaque année.",
  },
  {
    id: 'add_product', perm: 'products.write', keywords: ['ajouter produit', 'creer produit', 'nouveau produit', 'enregistrer produit', 'ajouter article', 'creer article', 'nouvel article', 'ajout produit'],
    title: 'Ajouter un produit', link: '/products',
    answer: "1. Ouvrez le menu **Produits**.\n2. Cliquez sur **Nouveau produit**.\n3. Renseignez le nom, l'unité (kg, L, boîte…), la catégorie, le **seuil d'alerte** et cochez les secteurs concernés.\n4. Enregistrez.\n\nLe système refuse les doublons (même nom, sans tenir compte des accents ni des majuscules, ou même référence). Un produit créé a un stock de **0** : ajoutez ensuite une entrée pour y mettre des quantités.",
  },
  {
    id: 'entry', perm: 'movement.entry', keywords: ['entree', 'ajouter du stock', 'augmenter le stock', 'enregistrer une entree', 'reception de marchandise', 'recevoir', 'livraison recue', 'mettre du stock', 'alimenter le stock', 'ajouter quantite'],
    title: 'Enregistrer une entrée de stock', link: '/stock',
    answer: "1. Menu **Mouvements de stock** → onglet **Entrée**.\n2. Choisissez le produit, le secteur destinataire, la quantité et la date.\n3. Indiquez le fournisseur (facultatif) et un commentaire.\n4. Enregistrez : le stock du secteur augmente immédiatement et l'opération apparaît dans l'historique.",
  },
  {
    id: 'exit', perm: 'movement.exit', keywords: ['sortie', 'retirer du stock', 'diminuer le stock', 'enregistrer une sortie', 'consommer', 'distribuer', 'sortir un produit', 'enlever du stock'],
    title: 'Enregistrer une sortie de stock', link: '/stock',
    answer: "1. Menu **Mouvements de stock** → onglet **Sortie**.\n2. Choisissez le produit, la quantité, la date et le **motif** (obligatoire : consommation, distribution, perte…).\n3. Enregistrez.\n\nUne sortie supérieure au stock disponible est **refusée** : le stock ne peut jamais devenir négatif.",
  },
  {
    id: 'transfer', perm: 'transfer.create', keywords: ['transfert', 'transferer', 'deplacer', 'envoyer vers un secteur', 'passer un produit', 'entre secteurs', 'changer de secteur'],
    title: 'Transférer un produit entre secteurs', link: '/stock',
    answer: "1. Menu **Mouvements de stock** → onglet **Transfert**.\n2. Choisissez le produit, le secteur source, le secteur destinataire et la quantité.\n3. Enregistrez.\n\nUn transfert crée automatiquement une sortie dans le secteur source et une entrée dans le secteur destinataire, en une seule opération sécurisée. Il apparaît dans l'historique comme « Transfert ».",
  },
  {
    id: 'adjustment', perm: 'adjustment.create', keywords: ['ajustement', 'corriger le stock', 'inventaire', 'erreur de stock', 'stock faux', 'rectifier', 'stock incorrect', 'ecart de stock', 'regularisation'],
    title: 'Corriger un stock (ajustement)', link: '/stock',
    answer: "1. Menu **Mouvements de stock** → onglet **Ajustement**.\n2. Choisissez le produit et le secteur, puis saisissez la **quantité réellement constatée** (par exemple après un comptage).\n3. Saisissez la **justification** (obligatoire, 5 caractères minimum).\n\nL'application calcule l'écart et l'enregistre dans l'historique : rien n'est modifié sans trace.",
  },
  {
    id: 'import', perm: 'import.run', keywords: ['importer', 'import', 'fichier', 'fichier excel', 'fichier csv', 'fichier pdf', 'charger un fichier', 'televerser', 'importation', 'liste de produits', 'xlsx'],
    title: 'Importer un fichier', link: '/import',
    answer: "1. Menu **Importation** → choisissez un fichier .xlsx, .csv ou .pdf (texte, pas de scan).\n2. Vérifiez la **correspondance des colonnes** reconnue automatiquement (Désignation → nom du produit, Qté → quantité…) et corrigez si besoin.\n3. Choisissez le **secteur** et la **nature des quantités**.\n4. Contrôlez le tableau de vérification (nouveaux, existants, doublons, erreurs), décochez les lignes à exclure puis validez.\n5. Consultez le rapport d'importation.\n\n**Important :** si vous choisissez « Aucun mouvement », les produits sont créés avec un stock de 0 (donc en rupture). Pour importer aussi les quantités, choisissez « Entrées ». Les PDF scannés (images) ne sont pas lus.",
  },
  {
    id: 'stock_zero', keywords: ['pourquoi tout est en rupture', 'tout est en rupture', 'stock a zero', 'quantite 0', 'quantite zero', 'tous les produits en rupture', 'pourquoi zero', 'stock vide', 'pourquoi 0', 'rien en stock', 'quantite totale 0'],
    title: 'Pourquoi tous mes produits sont à 0 ?', link: '/stock',
    answer: "Un produit créé (à la main ou par importation sans mouvement) démarre avec **0** en stock, donc il apparaît « en rupture ». Les quantités n'existent qu'à partir des **entrées** enregistrées.\n\nPour les renseigner :\n• une par une : **Mouvements de stock → Entrée** ;\n• en masse : **Importation**, en choisissant la nature « Entrées » (le fichier doit contenir une colonne quantité) ;\n• pour reprendre un inventaire existant, enregistrez-le comme entrée « stock initial ».",
  },
  {
    id: 'archive', perm: 'archive.read', keywords: ['archive', 'archives', 'archiver', 'cloturer', 'cloture', 'nouvelle annee', 'fin d annee', 'changement d annee', 'annee precedente', 'passer a 2027'],
    title: 'Archives annuelles', link: '/archives',
    answer: "Au début d'une nouvelle année, l'administrateur ouvre **Archives annuelles** et clôture l'année écoulée :\n• les opérations de l'année (entrées, sorties, transferts, ajustements, importations) quittent l'historique courant mais restent consultables et exportables ;\n• le **stock actuel est conservé** comme stock d'ouverture (rien n'est dupliqué) ;\n• une photographie du stock au 31/12 est enregistrée.\n\nUn bandeau sur le tableau de bord rappelle les années à clôturer. La clôture la plus récente peut être annulée.",
  },
  {
    id: 'delete', perm: 'history.delete', keywords: ['supprimer', 'effacer', 'supprimer historique', 'supprimer une ligne', 'corbeille', 'enlever une ligne', 'retirer de l historique'],
    title: 'Supprimer des éléments', link: '/history',
    answer: "• **Historique** : l'administrateur peut supprimer une ligne avec l'icône corbeille (confirmation demandée). Seule la ligne est supprimée : le **stock actuel n'est pas recalculé**. Pour corriger un stock, utilisez plutôt un **ajustement**.\n• **Fournisseur** : corbeille dans *Fournisseurs & catégories* ; ses anciennes entrées sont conservées.\n• **Produit** : il ne se supprime pas, il se **désactive** (icône marche/arrêt dans *Produits*) pour conserver l'historique.\n• Toutes les suppressions sont tracées dans le journal d'audit.",
  },
  {
    id: 'deactivate_product', perm: 'products.write', keywords: ['desactiver produit', 'supprimer produit', 'retirer produit', 'produit obsolete', 'arreter produit', 'reactiver produit'],
    title: 'Désactiver un produit', link: '/products',
    answer: "Dans **Produits**, cliquez sur l'icône marche/arrêt de la ligne et confirmez. Un produit désactivé n'est plus compté ni proposé pour de nouveaux mouvements, mais son historique est conservé. Vous pouvez le réactiver à tout moment (filtre « Désactivés »).",
  },
  {
    id: 'suppliers', perm: 'suppliers.read', keywords: ['fournisseur', 'ajouter fournisseur', 'creer fournisseur', 'nouveau fournisseur', 'categorie', 'ajouter categorie', 'creer categorie', 'gerer les categories'],
    title: 'Fournisseurs et catégories', link: '/referentials',
    answer: "Menu **Fournisseurs & catégories** : deux onglets. Vous pouvez ajouter, modifier ou supprimer un fournisseur (nom, contact, téléphone, email, adresse) et gérer les catégories de produits (une catégorie utilisée par des produits ne peut pas être supprimée). Les fournisseurs se choisissent ensuite lors d'une entrée de stock.",
  },
  {
    id: 'export', perm: 'reports.export', keywords: ['exporter', 'export', 'telecharger', 'rapport', 'rapports', 'imprimer', 'en pdf', 'en excel', 'sauvegarder en excel', 'extraire'],
    title: 'Exporter des rapports', link: '/history',
    answer: "Dans **Historique & rapports**, appliquez vos filtres (date, produit, secteur, type, utilisateur) puis cliquez sur **Excel** ou **PDF**. Le bouton **État des stocks (Excel)** exporte les quantités actuelles. Les archives annuelles s'exportent depuis leur page.",
  },
  {
    id: 'alerts_explain', keywords: ['alerte', 'alertes', 'seuil', 'seuil d alerte', 'rupture', 'stock faible', 'definition rupture', 'notification', 'pastille', 'chiffre rouge', 'cloche'],
    title: 'Comprendre les alertes', link: '/alerts',
    answer: "• **Rupture** : quantité à 0.\n• **Stock faible** : quantité inférieure ou égale au **seuil d'alerte** du produit.\n• **À réapprovisionner** : stock faible ou rupture, ou autonomie estimée inférieure au délai de réapprovisionnement (si l'historique est suffisant).\n\nLe chiffre rouge sur la cloche et dans le menu indique le nombre de produits en alerte. Pour changer le seuil d'un produit : *Produits → Modifier → Seuil d'alerte minimal* (un seuil à 0 désactive l'alerte « stock faible »).",
  },
  {
    id: 'forecast_explain', keywords: ['prevision', 'previsions', 'comment calcule', 'calcul', 'methode', 'consommation moyenne', 'historique insuffisant', 'donnees insuffisantes', 'fiable', 'estimation', 'date d epuisement', 'tendance'],
    title: 'Comment fonctionnent les prévisions', link: '/analytics',
    answer: "Les prévisions utilisent uniquement vos **sorties réelles** :\n• consommation journalière = total des sorties sur la période (30 jours par défaut) ÷ nombre de jours ;\n• jours restants = stock actuel ÷ consommation journalière ; date d'épuisement et date limite de réapprovisionnement (en tenant compte du délai de réappro) ;\n• tendance = comparaison avec la période précédente (±20 % par défaut) ;\n• anomalies = sorties très supérieures à l'habitude du produit.\n\nSi l'historique est insuffisant (par défaut moins de 3 sorties sur 14 jours), l'application **affiche un avertissement** au lieu d'inventer une prévision. L'administrateur règle ces paramètres dans *Paramètres & journal*.",
  },
  {
    id: 'roles', keywords: ['role', 'roles', 'permission', 'permissions', 'droits', 'autorisation', 'autorisations', 'administrateur', 'gestionnaire', 'responsable', 'qui peut'],
    title: 'Rôles et droits', link: '/',
    answer: "L'accès est **réservé** : les comptes sont créés ou validés par l'administrateur.\n\n• **Administrateur** : tout (utilisateurs, secteurs, paramètres, archives, suppression d'historique, tous les stocks).\n• **Gestionnaire de stock** : produits, fournisseurs, catégories, entrées/sorties, transferts, ajustements, importations, historiques, analyses et rapports sur **tous** les secteurs.\n• **Responsable de secteur** : les mêmes tâches que le gestionnaire (produits, entrées, sorties, transferts depuis son secteur, ajustements, importations, analyses, alertes, rapports) mais **uniquement pour son secteur**. Les fournisseurs et catégories restent en lecture seule.\n• **Consultant** : lecture seule (tableau de bord, produits, stocks, alertes, historique, analyses). Aucune modification possible.\n\nLes droits sont vérifiés par le serveur : masquer un bouton n'est pas la seule protection.",
  },
  {
    id: 'users', perm: 'users.manage', keywords: ['utilisateur', 'utilisateurs', 'compte', 'comptes', 'inscription', 'valider un compte', 'creer un compte', 'nouvel utilisateur', 'reinitialiser mot de passe', 'mot de passe oublie', 'desactiver un compte', 'accepter inscription'],
    title: 'Gérer les utilisateurs', link: '/users',
    answer: "Menu **Utilisateurs** (administrateur) :\n• les personnes qui demandent un accès (consultants) apparaissent « En attente » avec leur motif : cliquez sur **Valider**, choisissez leur rôle (et leur secteur pour un responsable) puis enregistrez ;\n• **Nouvel utilisateur** crée un compte avec rôle et secteur ;\n• quand quelqu'un clique sur « Mot de passe oublié », une pastille orange apparaît sur sa ligne : l'icône clé génère un **mot de passe temporaire** à lui communiquer ; il devra le changer dès sa première connexion ;\n• changez le statut pour désactiver un compte (réversible) ou utilisez la **corbeille** pour le supprimer : effacé s'il n'a rien fait, sinon conservé sans accès pour garder son nom dans l'historique ;\n• l'icône **activité** montre qui a fait quoi : connexions, entrées, sorties, transferts, ajustements, importations et dernières actions.",
  },
  {
    id: 'photo', keywords: ['photo', 'photo de profil', 'avatar', 'image de profil', 'mettre ma photo', 'changer ma photo', 'profil', 'qui a fait quoi', 'qui a fait'],
    title: 'Photo de profil et suivi « qui a fait quoi »', link: '/',
    answer: "Cliquez sur votre **photo ronde** en haut à droite (*Mon compte*) pour ajouter ou retirer votre photo ; elle est recadrée automatiquement.\n\nLa photo et le nom de chaque personne apparaissent dans l'**historique**, les derniers mouvements du tableau de bord, l'historique des produits et le journal d'audit : l'administrateur voit ainsi qui a fait quoi. Dans *Utilisateurs*, l'icône **activité** détaille les opérations et connexions d'une personne.",
  },
  {
    id: 'password', keywords: ['changer mon mot de passe', 'modifier mot de passe', 'mot de passe', 'changer de mot de passe', 'mdp'],
    title: 'Changer son mot de passe', link: '/',
    answer: "Cliquez sur l'icône **Mon compte** en haut à droite, section « Mot de passe » : saisissez l'actuel puis le nouveau (8 caractères minimum, lettres et chiffres).\n\nMot de passe **oublié** : sur la page de connexion, cliquez sur « Mot de passe oublié ? » et saisissez votre identifiant : l'administrateur est prévenu et vous communique un mot de passe temporaire, à changer dès la connexion.",
  },
  {
    id: 'theme', keywords: ['theme', 'sombre', 'clair', 'mode sombre', 'dark', 'mode nuit', 'couleurs', 'apparence'],
    title: 'Thème clair / sombre', link: '/',
    answer: "Cliquez sur l'icône **soleil/lune** en haut à droite (ou en haut à droite de la page de connexion). Votre choix est mémorisé sur cet appareil.",
  },
  {
    id: 'dashboard_explain', keywords: ['tableau de bord', 'dashboard', 'kpi', 'indicateur', 'indicateurs', 'periode', 'dates', 'graphique', 'graphiques', 'compteurs', 'du au'],
    title: 'Lire le tableau de bord', link: '/',
    answer: "• Les **compteurs** (produits suivis, stock faible, ruptures, quantité totale) montrent l'**état actuel** du stock : ils ne dépendent pas des dates.\n• La **période** (du/au, raccourcis 7 j, 30 j…) concerne uniquement les graphiques *Évolution des mouvements* et *Produits les plus consommés*.\n• Le filtre **secteur** s'applique à tout.\n• « Quantité totale » additionne des unités différentes (kg, L, boîtes…) : c'est un ordre de grandeur, pas une valeur comptable.",
  },
  {
    id: 'history', perm: 'history.read', keywords: ['historique', 'filtrer', 'filtre', 'retrouver une operation', 'chercher une operation', 'qui a fait', 'journal des mouvements'],
    title: 'Consulter l’historique', link: '/history',
    answer: "Menu **Historique & rapports** : filtrez par type d'opération, dates, produit, secteur et utilisateur, puis exportez en Excel ou PDF. Le bouton **Réinitialiser** remet tous les filtres à zéro. Les années clôturées se consultent via le filtre *Période* ou la page *Archives annuelles*.",
  },
  {
    id: 'settings', perm: 'settings.manage', keywords: ['parametre', 'parametres', 'reglage', 'reglages', 'delai de reapprovisionnement', 'fenetre de calcul', 'configurer les previsions', 'journal d audit', 'audit'],
    title: 'Paramètres et journal d’audit', link: '/settings',
    answer: "Menu **Paramètres & journal** (administrateur) : réglez la période de calcul de la consommation, l'horizon de prévision, le délai de réapprovisionnement, le seuil de tendance, l'historique minimal et la sensibilité des anomalies. L'onglet **Journal d'audit** liste les 200 dernières opérations sensibles (connexions, créations, suppressions, exports…).",
  },
  {
    id: 'sectors', perm: 'sectors.manage', keywords: ['creer un secteur', 'nouveau secteur', 'ajouter un secteur', 'gerer les secteurs', 'modifier secteur'],
    title: 'Gérer les secteurs', link: '/sectors',
    answer: "Menu **Secteurs** (administrateur) : créez un secteur, renommez-le ou désactivez-le. Chaque secteur a ses propres quantités de stock.",
  },
  {
    id: 'duplicates', keywords: ['doublon', 'doublons', 'meme produit', 'produit en double', 'deja existant', 'produit existe deja'],
    title: 'Anti-doublons', link: '/products',
    answer: "Deux produits sont considérés identiques si leur nom est le même sans tenir compte des accents, majuscules, espaces et ponctuation (« Paracétamol 500 mg » = « paracetamol  500 MG »), ou s'ils ont la même référence. Création et importation refusent ou ignorent les doublons ; dans un import, la 2ᵉ occurrence d'un produit est signalée « Doublon ».",
  },
  {
    id: 'search', keywords: ['rechercher', 'recherche', 'chercher', 'trouver un produit', 'reinitialiser la recherche', 'effacer les filtres', 'vider la recherche'],
    title: 'Rechercher et filtrer', link: '/products',
    answer: "Chaque liste a une barre de recherche (insensible aux accents et aux majuscules) et des filtres. Le bouton **Réinitialiser** (ou la croix dans la barre de recherche) remet tout à zéro.",
  },
  {
    id: 'security', keywords: ['securite', 'sauvegarde', 'backup', 'donnees perdues', 'confidentialite', 'protection'],
    title: 'Sécurité et sauvegarde', link: '/',
    answer: "Les mots de passe sont chiffrés, les droits vérifiés côté serveur et les opérations sensibles tracées. Pensez à **sauvegarder la base PostgreSQL** régulièrement (outil de sauvegarde de votre hébergeur) et à exporter vos rapports (Excel) et vos archives annuelles.",
  },
];

/** Meilleur sujet d'aide pour une question : score = mots-clés retrouvés (expressions comptent plus). */
export function matchTopic(question) {
  const tokens = tokenize(question);
  const q = tokens.join(' ');
  let best = null;
  for (const t of TOPICS) {
    let score = 0;
    for (const kw of t.keywords) {
      if (kw.includes(' ')) {
        if (hasWord(tokens, q, kw)) score += 3 + kw.split(' ').length * 0.2;
        else {
          const parts = kw.split(' ').filter((w) => !isStop(w));
          if (parts.length >= 2 && parts.every((w) => hasWord(tokens, q, w))) score += 2.5;
        }
      }
      else if (hasWord(tokens, q, kw)) score += 2;
    }
    if (score > 0 && (!best || score > best.score)) best = { topic: t, score };
  }
  return best;
}
