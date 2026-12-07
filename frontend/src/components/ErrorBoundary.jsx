import { Component } from 'react';

/** Affiche un message et des boutons au lieu d'un écran blanc si une page rencontre une erreur. */
export default class ErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { console.error('Erreur d’affichage :', error, info?.componentStack); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto mt-16 max-w-md rounded-lg border border-danger/50 bg-surface p-6 text-center">
        <h2 className="mb-2 text-2xl font-semibold">Un problème d’affichage est survenu</h2>
        <p className="mb-4 text-sm text-muted">Vos données ne sont pas affectées. Rechargez la page pour continuer.</p>
        <div className="flex justify-center gap-2">
          <button className="btn-primary" onClick={() => window.location.reload()}>Recharger la page</button>
          <button className="btn-ghost" onClick={() => { window.location.href = '/'; }}>Tableau de bord</button>
        </div>
      </div>
    );
  }
}
