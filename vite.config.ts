import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base relative : le site fonctionne aussi bien à la racine d'un domaine
// que dans un sous-dossier (GitHub Pages par exemple).
export default defineConfig({
  base: './',
  plugins: [react()],
});
