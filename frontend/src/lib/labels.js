/** Libellés lisibles des actions du journal d'audit. */
const ACTIONS = {
  'login.success': 'Connexion', 'login.failed': 'Échec de connexion', logout: 'Déconnexion',
  'user.register': "Demande d'accès", 'user.create': 'Création de compte', 'user.update': 'Modification de compte', 'user.delete': 'Suppression de compte',
  'user.password_change': 'Changement de mot de passe', 'user.password_reset': 'Mot de passe temporaire attribué', 'user.forgot_password': 'Mot de passe oublié signalé',
  'user.profile_update': 'Mise à jour du profil', 'user.photo_update': 'Photo de profil modifiée', 'user.photo_delete': 'Photo de profil retirée',
  'product.create': 'Création de produit', 'product.update': 'Modification de produit', 'product.activate': 'Produit réactivé', 'product.deactivate': 'Produit désactivé',
  'product.add_sector': 'Produit ajouté à un secteur', 'product.attach_sector': 'Produit rattaché à un secteur',
  'stock.entry': 'Entrée de stock', 'stock.exit': 'Sortie de stock', 'stock.transfer': 'Transfert', 'stock.adjustment': 'Ajustement de stock',
  'import.upload': 'Fichier importé (lecture)', 'import.commit': 'Importation validée', 'history.delete': "Suppression d'une ligne d'historique",
  'archive.close': 'Année clôturée', 'archive.reopen': 'Clôture annulée', 'report.export': 'Export de rapport', 'settings.update': 'Paramètres modifiés',
  'supplier.create': 'Création de fournisseur', 'supplier.update': 'Modification de fournisseur', 'supplier.delete': 'Suppression de fournisseur',
  'category.create': 'Création de catégorie', 'category.update': 'Modification de catégorie', 'category.delete': 'Suppression de catégorie',
  'sector.create': 'Création de secteur', 'sector.update': 'Modification de secteur', 'alerts.refresh': 'Recalcul des alertes',
};
export const actionLabel = (a) => ACTIONS[a] || a;
