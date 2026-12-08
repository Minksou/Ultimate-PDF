# Ultimate PDF (RH Ultimate PDF)

**La boîte à outils PDF gratuite pour les ressources humaines, qui fonctionne entièrement sur votre ordinateur.**

Ultimate PDF est une application Windows gratuite et open source, dans l'esprit d'iLovePDF, pensée pour les équipes RH :
découper les bulletins de paie, caviarder un document, préparer un bordereau de pièces, signer un contrat,
protéger un fichier par mot de passe… et tous les outils PDF du quotidien (fusionner, diviser, convertir en Word, compresser…).

L'interface est en français et en anglais (« RH Ultimate PDF » / « HR Ultimate PDF »).

## 🔒 Vos documents ne quittent jamais votre ordinateur

C'est le principe de base de l'application :

- **Tout le traitement se fait en local**, sur votre poste. Aucun fichier, aucune donnée de salarié n'est envoyé
  sur un serveur, ni chez nous ni chez une entreprise tierce. Il n'y a d'ailleurs aucun serveur : le projet n'en a pas.
- **Pas de compte, pas d'inscription, pas de publicité, pas de statistiques d'utilisation.**
- **Fonctionne hors ligne** : vous pouvez couper Internet, tous les outils continuent de marcher.
- La seule connexion que fait l'application est la **vérification des mises à jour** au démarrage : elle lit sur
  GitHub un petit fichier qui indique le numéro de la dernière version. Aucun document n'est concerné.
- L'application est verrouillée par une politique de sécurité stricte qui lui interdit de contacter d'autres sites.
- Le code est public : n'importe qui peut vérifier ce qu'il fait.

C'est ce qui permet de l'utiliser sans risque pour des documents confidentiels (paie, contrats, arrêts maladie,
dossiers disciplinaires…) et dans le respect du RGPD.

## 📥 Installation (Windows)

1. Ouvrez la page de la [dernière version](https://github.com/Minksou/Ultimate-PDF/releases/latest).
2. Dans la partie **Assets**, téléchargez le fichier qui se termine par **`_x64-setup.exe`**.
3. Lancez-le et suivez l'installation (quelques secondes, pas besoin d'être administrateur).

> **Message « Windows a protégé votre ordinateur » ?** L'installateur n'est pas signé par un certificat payant,
> donc Windows SmartScreen affiche cet avertissement la première fois. Cliquez sur **Informations complémentaires**,
> puis sur **Exécuter quand même**.

**Mises à jour automatiques** : à chaque démarrage, l'application regarde si une nouvelle version existe et vous
propose de l'installer en un clic. Les mises à jour sont signées numériquement : l'application refuse toute mise à jour
qui ne viendrait pas de ce projet.

## 🧰 Les outils

### Espace RH

| Outil | Ce qu'il fait |
| --- | --- |
| **Bulletins de paie par salarié** | Découpe le PDF de paie du mois en un fichier par salarié, nommé automatiquement (ex. `Paie_2026-12_DUPONT_Marie.pdf`). Il suffit de cliquer sur le nom d'un salarié sur la première page. Mot de passe facultatif : aucun, le même pour tous, ou un par salarié à partir d'un fichier Excel ou CSV. Les fichiers sont regroupés dans un ZIP. |
| **Caviarder un document** | Noircit définitivement des noms, salaires, numéros de sécurité sociale, e-mails, téléphones, IBAN… avant de transmettre un dossier (prud'hommes, demande d'accès RGPD, CV anonyme). Recherche automatique ou zones dessinées à la main. Les pages caviardées sont converties en image : le texte masqué n'est plus du tout présent dans le fichier, et l'outil le vérifie automatiquement. |
| **Bordereau de pièces** | Ajoute un tampon « Pièce n° 1, 2, 3… » sur chaque document et génère la page de bordereau qui les liste, pour un contentieux ou un contrôle. Résultat en un seul PDF ou en fichiers séparés dans un ZIP. |
| **Signer un PDF** | Dessinez votre signature, écrivez-la ou importez une image (le fond blanc devient transparent). Placez-la où vous voulez, déplacez-la, redimensionnez-la, ajoutez « Lu et approuvé, le … ». La signature peut être mémorisée sur votre ordinateur. Il s'agit d'une signature simple (comme une signature scannée), pas d'une signature électronique qualifiée. |
| **Protéger par mot de passe** | Verrouille un document confidentiel avec un mot de passe (chiffrement AES-256, le standard le plus solide des PDF). |

### Outils PDF

| Outil | Ce qu'il fait |
| --- | --- |
| **Fusionner PDF** | Assemble plusieurs PDF. Toutes les pages s'affichent en miniatures : glissez-déposez-les pour choisir leur ordre, pivotez, dupliquez ou retirez une page. |
| **Diviser PDF** | Par plages (`1-3, 5, 8-fin`), par lots de N pages, ou en choisissant les pages de chaque fichier. |
| **PDF en Word** | Produit un `.docx` modifiable qui garde la mise en page d'origine. S'ouvre dans Word ou LibreOffice. |
| **Compresser PDF** | Réduit le poids du fichier (images recompressées) pour l'envoyer plus facilement par e-mail. |
| **Images en PDF** | Réunit des photos JPG ou PNG dans un seul PDF. |
| **PDF en images** | Transforme chaque page en image JPG ou PNG. |
| **Pivoter PDF** | Tourne toutes les pages ou seulement celles qui sont à l'envers. |
| **Numéroter les pages** | Ajoute des numéros de page à l'endroit choisi. |
| **Filigrane** | Écrit « CONFIDENTIEL » ou un autre texte sur un PDF ou sur une photo (JPG, PNG). |

## Limites connues

- PDF en Word : pas de reconnaissance de caractères (OCR) pour les documents scannés, qui restent des images.
- Les PDF déjà protégés par un mot de passe ne peuvent pas être modifiés.
- Application disponible pour Windows uniquement pour le moment.

---

## Pour les développeurs

Le cœur de l'application est une application web (Vite + React + TypeScript) emballée en logiciel de bureau avec
[Tauri](https://tauri.app). Tous les traitements PDF sont faits en JavaScript dans l'application, avec
[pdf-lib](https://pdf-lib.js.org), [pdf.js](https://mozilla.github.io/pdf.js/), [docx](https://docx.js.org),
[JSZip](https://stuk.github.io/jszip/), [dnd-kit](https://dndkit.com) et
[@cantoo/pdf-lib](https://github.com/cantoo-scribe/pdf-lib) (chiffrement).

```bash
npm install
npm run dev        # version web de développement
npm run build      # vérification TypeScript + build dans dist/
npm run app:dev    # application de bureau (Windows, Rust requis)
npm run app:build  # produit l'installateur
```

```
src/
  App.tsx        accueil, menus et routes (#/fusionner, #/signer, #/caviarder…)
  tools/         un composant par outil
  components/    éléments partagés (zone de dépôt, miniatures, icônes…)
  lib/           traitements PDF (fusion, caviardage, signature, chiffrement…)
src-tauri/       application Windows (Tauri) : fenêtre, enregistrement des fichiers, mises à jour
```

**Publier une nouvelle version** : onglet **Actions → Publier une version → Run workflow**, avec un numéro plus grand
que le précédent (ex. `0.6.0`). Le workflow construit l'installateur, le signe et crée la version GitHub ; les
applications installées la proposent à leur prochain lancement. La clé de signature des mises à jour est rangée dans
le secret `TAURI_SIGNING_PRIVATE_KEY` du dépôt (la clé publique est dans `src-tauri/tauri.conf.json`) : ne la perdez
pas, sinon les applications installées ne pourront plus se mettre à jour.
