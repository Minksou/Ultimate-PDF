import { lazy, Suspense, useEffect, useState } from 'react';
import { UpdateBanner } from './components/UpdateBanner';
import { LangSwitcher } from './components/LangSwitcher';
import { SavedToast } from './components/SavedToast';
import { getLang, setLang as storeLang, tr, type Lang } from './lib/i18n';
import { LockIcon, MaskIcon, PayslipIcon, PeopleIcon, PenIcon, ShieldIcon, StackIcon } from './components/Icons';

// Chaque outil est chargé à la demande pour que l'accueil s'affiche vite
const MergeTool = lazy(() => import('./tools/MergeTool').then((m) => ({ default: m.MergeTool })));
const SplitTool = lazy(() => import('./tools/SplitTool').then((m) => ({ default: m.SplitTool })));
const WordTool = lazy(() => import('./tools/WordTool').then((m) => ({ default: m.WordTool })));
const CompressTool = lazy(() => import('./tools/CompressTool').then((m) => ({ default: m.CompressTool })));
const ImagesToPdfTool = lazy(() => import('./tools/ImagesToPdfTool').then((m) => ({ default: m.ImagesToPdfTool })));
const PdfToImagesTool = lazy(() => import('./tools/PdfToImagesTool').then((m) => ({ default: m.PdfToImagesTool })));
const RotateTool = lazy(() => import('./tools/RotateTool').then((m) => ({ default: m.RotateTool })));
const NumbersTool = lazy(() => import('./tools/NumbersTool').then((m) => ({ default: m.NumbersTool })));
const PayslipTool = lazy(() => import('./tools/PayslipTool').then((m) => ({ default: m.PayslipTool })));
const SignTool = lazy(() => import('./tools/SignTool').then((m) => ({ default: m.SignTool })));
const RedactTool = lazy(() => import('./tools/RedactTool').then((m) => ({ default: m.RedactTool })));
const ExhibitsTool = lazy(() => import('./tools/ExhibitsTool').then((m) => ({ default: m.ExhibitsTool })));
const ProtectTool = lazy(() => import('./tools/ProtectTool').then((m) => ({ default: m.ProtectTool })));
const WatermarkTool = lazy(() => import('./tools/WatermarkTool').then((m) => ({ default: m.WatermarkTool })));

interface ToolInfo {
  path: string;
  title: string;
  description: string;
  icon: string;
  color: string;
  /** Titre court pour la barre du haut. */
  short?: string;
}

const getTools = (): ToolInfo[] => [
  { path: 'fusionner', title: tr('Fusionner PDF', 'Merge PDF'), description: tr('Combinez plusieurs PDF et placez chaque page où vous voulez.', 'Combine several PDFs and place every page exactly where you want.'), icon: '⧉', color: '#e5322d' },
  { path: 'diviser', title: tr('Diviser PDF', 'Split PDF'), description: tr('Séparez un PDF en plusieurs fichiers, par plages ou page par page.', 'Split a PDF into several files, by page ranges or page by page.'), icon: '✂', color: '#e5932d' },
  { path: 'pdf-en-word', title: tr('PDF en Word', 'PDF to Word'), description: tr('Transformez un PDF en document modifiable (.docx), à ouvrir dans Word ou LibreOffice.', 'Turn a PDF into an editable document (.docx) that opens in Word or LibreOffice.'), icon: 'W', color: '#2d7be5' },
  { path: 'compresser', title: tr('Compresser PDF', 'Compress PDF'), short: tr('Compresser', 'Compress'), description: tr('Réduisez le poids de votre PDF pour l’envoyer plus facilement.', 'Make your PDF smaller so it is easier to send.'), icon: '⇲', color: '#20a35a' },
  { path: 'images-en-pdf', title: tr('Images en PDF', 'Images to PDF'), short: tr('Images → PDF', 'Images → PDF'), description: tr('Réunissez vos photos JPG ou PNG dans un seul PDF.', 'Combine your JPG or PNG photos into a single PDF.'), icon: '▣', color: '#e5b82d' },
  { path: 'pdf-en-images', title: tr('PDF en images', 'PDF to images'), short: tr('PDF → Images', 'PDF → Images'), description: tr('Transformez chaque page en image JPG ou PNG.', 'Turn every page into a JPG or PNG image.'), icon: '◩', color: '#d6447f' },
  { path: 'pivoter', title: tr('Pivoter PDF', 'Rotate PDF'), short: tr('Pivoter', 'Rotate'), description: tr('Tournez toutes les pages ou seulement celles à l’envers.', 'Rotate all pages or only the upside-down ones.'), icon: '⟳', color: '#8e44d6' },
  { path: 'numeroter', title: tr('Numéroter les pages', 'Add page numbers'), short: tr('Numéroter', 'Numbers'), description: tr('Ajoutez des numéros de page où vous voulez.', 'Add page numbers wherever you want.'), icon: '#', color: '#13a3a3' },
  { path: 'filigrane', title: tr('Filigrane', 'Watermark'), description: tr('Écrivez « CONFIDENTIEL » ou un autre texte sur un PDF ou une photo (JPG, PNG).', 'Write "CONFIDENTIAL" or another text on a PDF or a photo (JPG, PNG).'), icon: '≋', color: '#6b7a8f' },
];

const getSoon = (): string[] => [];

/** Nom affiché de l'application (le logiciel lui-même s'appelle Ultimate PDF). */
export const brand = () => tr('RH Ultimate PDF', 'HR Ultimate PDF');

interface HrTool {
  path?: string;
  title: string;
  description: string;
  Icon: (p: { size?: number }) => React.JSX.Element;
  short?: string;
}

const getHrTools = (): HrTool[] => [
  { path: 'bulletins-de-paie', title: tr('Bulletins de paie par salarié', 'Payslips per employee'), short: tr('Bulletins', 'Payslips'), description: tr('Découpez le PDF de paie en un fichier par salarié, nommé automatiquement, avec mot de passe si besoin.', 'Split the payroll PDF into one file per employee, named automatically, with a password if needed.'), Icon: PayslipIcon },
  { path: 'caviarder', title: tr('Caviarder un document', 'Redact a document'), short: tr('Caviarder', 'Redact'), description: tr('Noircissez définitivement noms, salaires, n° de sécu… avant de transmettre un dossier (prud’hommes, demande RGPD, CV anonyme).', 'Permanently black out names, salaries, ID numbers… before sharing a file (tribunal, GDPR request, anonymous CV).'), Icon: MaskIcon },
  { path: 'bordereau', title: tr('Bordereau de pièces', 'Exhibit list'), short: tr('Bordereau', 'Exhibits'), description: tr('Numérotez vos pièces (« Pièce n° 1, 2… ») et générez le bordereau pour un contentieux ou un contrôle.', 'Number your exhibits ("Exhibit 1, 2…") and generate the list for a dispute or an audit.'), Icon: StackIcon },
  { path: 'signer', title: tr('Signer un PDF', 'Sign a PDF'), short: tr('Signer', 'Sign'), description: tr('Dessinez, écrivez ou importez votre signature et placez-la sur un contrat, un avenant, une attestation…', 'Draw, type or import your signature and place it on a contract, amendment, certificate…'), Icon: PenIcon },
  { path: 'proteger', title: tr('Protéger par mot de passe', 'Password-protect'), short: tr('Protéger', 'Protect'), description: tr('Verrouillez un document confidentiel avec un mot de passe (chiffrement AES-256).', 'Lock a confidential document with a password (AES-256 encryption).'), Icon: LockIcon },
];

function useRoute() {
  const get = () => window.location.hash.replace(/^#\/?/, '');
  const [route, setRoute] = useState(get);
  useEffect(() => {
    const on = () => {
      setRoute(get());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

function Home() {
  return (
    <section className="home">
      <div className="hero">
        <span className="hero-tag"><PeopleIcon size={16} /> {tr('Pensé pour les ressources humaines', 'Built for human resources')}</span>
        <h1>{tr('La boîte à outils PDF des RH', 'The PDF toolbox for HR')}</h1>
        <p className="lead">
          {tr(
            'Contrats, CV, dossiers de contentieux, demandes RGPD : préparez vos documents RH en quelques clics. Les données de vos salariés ne quittent jamais votre ordinateur.',
            'Contracts, CVs, dispute files, GDPR requests: prepare your HR documents in a few clicks. Your employees’ data never leaves your computer.',
          )}
        </p>
        <ul className="trust">
          <li><ShieldIcon /> {tr('100 % hors ligne', '100% offline')}</li>
          <li><ShieldIcon /> {tr('Aucune donnée envoyée', 'No data sent anywhere')}</li>
          <li><ShieldIcon /> {tr('Pensé pour le RGPD', 'Designed with GDPR in mind')}</li>
        </ul>
      </div>

      <h2 className="section-title">{tr('Espace RH', 'HR space')}</h2>
      <div className="tool-cards hr-cards">
        {getHrTools().map((t) =>
          t.path ? (
            <a key={t.title} className="tool-card hr" href={`#/${t.path}`}>
              <span className="tool-icon hr-icon"><t.Icon /></span>
              <h2>{t.title}</h2>
              <p>{t.description}</p>
            </a>
          ) : (
            <div key={t.title} className="tool-card hr soon">
              <span className="tool-icon hr-icon"><t.Icon /></span>
              <h2>{t.title}</h2>
              <p>{t.description}</p>
              <span className="soon-pill">{tr('Bientôt', 'Coming soon')}</span>
            </div>
          ),
        )}
      </div>

      <h2 className="section-title">{tr('Outils PDF', 'PDF tools')}</h2>
      <div className="tool-cards">
        {getTools().map((t) => (
          <a key={t.path} className="tool-card" href={`#/${t.path}`}>
            <span className="tool-icon" style={{ background: t.color }}>{t.icon}</span>
            <h2>{t.title}</h2>
            <p>{t.description}</p>
          </a>
        ))}
        {getSoon().map((s) => (
          <div key={s} className="tool-card soon">
            <span className="tool-icon">…</span>
            <h2>{s}</h2>
            <p>{tr('Bientôt disponible', 'Coming soon')}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function PdfMenu({ route }: { route: string }) {
  const [open, setOpen] = useState(false);
  const tools = getTools();
  const current = tools.find((t) => t.path === route);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [open]);
  return (
    <div className="menu">
      <button type="button" className={`menu-btn${current ? ' active' : ''}`} aria-expanded={open} onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}>
        {current ? current.short ?? current.title : tr('Outils PDF', 'PDF tools')} <span className="lang-caret">▾</span>
      </button>
      {open && (
        <ul className="menu-list" role="menu">
          {tools.map((t) => (
            <li key={t.path} role="none">
              <a role="menuitem" href={`#/${t.path}`} className={route === t.path ? 'active' : ''} onClick={() => setOpen(false)}>
                <span className="menu-icon" style={{ background: t.color }}>{t.icon}</span>
                {t.title}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function App() {
  const route = useRoute();
  const [lang, setLangState] = useState<Lang>(getLang());
  const changeLang = (l: Lang) => {
    storeLang(l);
    setLangState(l);
  };
  useEffect(() => {
    document.title = brand();
  }, [lang]);
  let page;
  switch (route) {
    case 'fusionner':
      page = <MergeTool />;
      break;
    case 'diviser':
      page = <SplitTool />;
      break;
    case 'pdf-en-word':
      page = <WordTool />;
      break;
    case 'compresser':
      page = <CompressTool />;
      break;
    case 'images-en-pdf':
      page = <ImagesToPdfTool />;
      break;
    case 'pdf-en-images':
      page = <PdfToImagesTool />;
      break;
    case 'pivoter':
      page = <RotateTool />;
      break;
    case 'numeroter':
      page = <NumbersTool />;
      break;
    case 'filigrane':
      page = <WatermarkTool />;
      break;
    case 'bulletins-de-paie':
      page = <PayslipTool />;
      break;
    case 'signer':
      page = <SignTool />;
      break;
    case 'caviarder':
      page = <RedactTool />;
      break;
    case 'bordereau':
      page = <ExhibitsTool />;
      break;
    case 'proteger':
      page = <ProtectTool />;
      break;
    default:
      page = <Home />;
  }
  return (
    <>
      <header className="topbar">
        <a href="#/" className="logo">
          <span className="logo-mark"><PeopleIcon size={20} /></span>
          <span className="logo-text">
            <span className="logo-hr">{tr('RH', 'HR')}</span> Ultimate PDF
          </span>
        </a>
        <nav>
          <a href="#/" className={route === '' ? 'active' : ''}>{tr('Accueil', 'Home')}</a>
          {getHrTools().filter((t) => t.path).map((t) => (
            <a key={t.path} href={`#/${t.path}`} className={`nav-hr${route === t.path ? ' active' : ''}`}>
              <t.Icon size={16} /> {t.short ?? t.title}
            </a>
          ))}
          <PdfMenu route={route} />
        </nav>
        <LangSwitcher lang={lang} onChange={changeLang} />
      </header>
      <UpdateBanner />
      <main key={route}>
        <Suspense fallback={<p className="empty">{tr('Chargement…', 'Loading…')}</p>}>{page}</Suspense>
      </main>
      <SavedToast />
      <footer className="footer">
        {tr(
          `${brand()} · gratuit et open source · les données de vos salariés restent sur votre appareil`,
          `${brand()} · free and open source · your employees’ data stays on your device`,
        )}
      </footer>
    </>
  );
}
