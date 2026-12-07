export const ROLES = [
  { code: 'admin', label: 'Administrateur' },
  { code: 'gestionnaire', label: 'Gestionnaire de stock' },
  { code: 'responsable', label: 'Responsable de secteur' },
  { code: 'consultant', label: 'Consultant (lecture seule)' },
];

export const PERMISSIONS = [
  ['users.manage', 'Gérer les utilisateurs'],
  ['sectors.manage', 'Créer et gérer les secteurs'],
  ['settings.manage', 'Gérer les paramètres'],
  ['audit.read', "Consulter le journal d'audit"],
  ['products.read', 'Consulter les produits'],
  ['products.write', 'Créer et modifier les produits'],
  ['suppliers.read', 'Consulter les fournisseurs'],
  ['suppliers.write', 'Gérer les fournisseurs'],
  ['categories.write', 'Gérer les catégories'],
  ['stock.read', 'Consulter les stocks'],
  ['movement.entry', 'Enregistrer des entrées'],
  ['movement.exit', 'Enregistrer des sorties'],
  ['transfer.create', 'Effectuer des transferts entre secteurs'],
  ['adjustment.create', 'Corriger des stocks (ajustements)'],
  ['import.run', 'Importer des documents'],
  ['history.read', 'Consulter les historiques'],
  ['reports.export', 'Exporter des rapports'],
  ['analytics.read', 'Consulter analyses et prévisions'],
  ['assistant.use', "Utiliser l'assistant"],
  ['archive.read', 'Consulter les archives annuelles'],
  ['archive.manage', 'Clôturer ou rouvrir une année'],
  ['history.delete', "Supprimer des lignes d'historique"],
];

const ALL = PERMISSIONS.map(([c]) => c);

export const ROLE_PERMISSIONS = {
  admin: ALL,
  gestionnaire: ALL.filter((c) => !['users.manage', 'sectors.manage', 'settings.manage', 'audit.read', 'archive.manage', 'history.delete'].includes(c)),
  consultant: ['products.read', 'suppliers.read', 'stock.read', 'history.read', 'analytics.read', 'assistant.use'],
  // Responsable : mêmes tâches que le gestionnaire, mais limitées à SON secteur (appliqué côté serveur)
  responsable: [
    'products.read', 'products.write', 'suppliers.read', 'stock.read', 'movement.entry', 'movement.exit',
    'transfer.create', 'adjustment.create', 'import.run', 'history.read', 'reports.export', 'analytics.read', 'assistant.use',
  ],
};
