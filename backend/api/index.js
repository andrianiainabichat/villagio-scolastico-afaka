// Point d'entrée pour Vercel (fonction serverless) : exporte simplement l'application Express.
// En local, on continue d'utiliser "npm run dev" (src/server.js).
import { app } from '../src/app.js';

export default app;
