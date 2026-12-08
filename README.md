# Ultimate PDF

Convertisseur de fichiers PDF gratuit et open source, dans l'esprit d'iLovePDF.

**Tout est traité dans le navigateur** : les fichiers ne sont jamais envoyés sur un serveur.

## Outils disponibles

| Outil | Ce qu'il fait |
| --- | --- |
| **Fusionner PDF** | Ajoutez plusieurs PDF : toutes leurs pages s'affichent en miniatures, chacune marquée de la lettre et de la couleur de son fichier. Glissez-déposez les pages pour choisir leur place, pivotez, dupliquez ou retirez une page. Raccourcis : trier par fichier, alterner les fichiers (A1, B1, A2, B2…), inverser l'ordre. |
| **Diviser PDF** | Trois modes : **par plages** (`1-3, 5, 8-fin`, ou ciseaux entre les miniatures), **par lots** (toutes les N pages) et **au choix** (vous créez des fichiers et cliquez sur les pages à mettre dans chacun, dans l'ordre voulu ; une page peut aller dans plusieurs fichiers). Plusieurs fichiers sont téléchargés dans un ZIP. |
| **PDF en Word** | Produit un `.docx` modifiable : paragraphes, titres, gras, italique, taille et police du texte sont reconstruits. Les pages scannées (sans texte) sont insérées comme images. |

## Développement

```bash
npm install
npm run dev      # serveur de développement
npm run build    # vérification TypeScript + build de production dans dist/
npm run preview  # sert le build de production
```

Stack : [Vite](https://vite.dev) + React + TypeScript,
[pdf-lib](https://pdf-lib.js.org) (création des PDF),
[pdf.js](https://mozilla.github.io/pdf.js/) (miniatures et lecture du texte),
[docx](https://docx.js.org) (génération Word),
[dnd-kit](https://dndkit.com) (glisser-déposer),
[JSZip](https://stuk.github.io/jszip/) (archives).

```
src/
  App.tsx            accueil + navigation (#/fusionner, #/diviser, #/pdf-en-word)
  tools/             un composant par outil
  components/        zone de dépôt, miniature de page
  lib/pages.ts       assemblage de pages (fusion / division), lecture des plages
  lib/toWord.ts      conversion PDF → Word
```

## Mise en ligne

Le site est 100 % statique. Le workflow `.github/workflows/deploy.yml` le publie sur
GitHub Pages à chaque push sur `main` : il suffit d'activer **Settings → Pages → Source : GitHub Actions**
dans le dépôt. Il fonctionne aussi tel quel sur Netlify, Vercel ou Cloudflare Pages (`npm run build`, dossier `dist`).

## Limites connues

- PDF en Word : les tableaux, les mises en page sur plusieurs colonnes et les images au milieu du texte
  ne sont pas encore reconstruits. Pas de reconnaissance de caractères (OCR) pour les scans.
- Les PDF protégés par mot de passe ne sont pas pris en charge.

## Application Windows (.exe)

Le même code est aussi emballé en application de bureau avec [Tauri](https://tauri.app) (dossier `src-tauri/`).
Elle fonctionne entièrement hors ligne et **se met à jour toute seule** : au démarrage, elle regarde la dernière
version publiée sur GitHub et propose de l'installer.

**Télécharger** : page [Releases](https://github.com/Minksou/Ultimate-PDF/releases/latest), fichier `…_x64-setup.exe`.

**Publier une nouvelle version** : onglet **Actions → Publier une version → Run workflow**, saisir un numéro plus
grand que le précédent (ex. `0.2.0`). Le workflow construit l'installateur, le signe et crée la version GitHub ;
les applications installées la proposent à leur prochain lancement.

La signature des mises à jour utilise une clé privée rangée dans le secret `TAURI_SIGNING_PRIVATE_KEY` du dépôt
(la clé publique correspondante est dans `src-tauri/tauri.conf.json`). Ne la perdez pas : sans elle, les
applications déjà installées ne pourront plus se mettre à jour.

En local (Windows, avec [Rust](https://rustup.rs) installé) : `npm run app:dev` pour tester, `npm run app:build`
pour produire l'installateur.
