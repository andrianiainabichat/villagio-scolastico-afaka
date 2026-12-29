export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const CONSTRAINT_MESSAGES = {
  stock_movements_quantity_check: 'une quantité est nulle ou trop petite (minimum 0,001 ; elle est arrondie à zéro)',
  stock_movements_quantity_after_check: 'le stock deviendrait négatif',
  stocks_quantity_check: 'le stock deviendrait négatif',
  products_min_threshold_check: 'le seuil minimal ne peut pas être négatif',
  stock_transfers_quantity_check: 'la quantité transférée doit être supérieure à 0',
  stock_transfers_check: 'les secteurs source et destination doivent être différents',
};

/** Message lisible pour une erreur de contrainte PostgreSQL (23514), sinon null. */
export function describeDbError(err) {
  if (!err || err.code !== '23514') return null;
  return CONSTRAINT_MESSAGES[err.constraint] || `règle de cohérence « ${err.constraint || 'inconnue'} » non respectée`;
}
