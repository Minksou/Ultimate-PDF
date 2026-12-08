import { lazy, Suspense, useEffect, useState } from 'react';
import { UpdateBanner } from './components/UpdateBanner';
import { LangSwitcher } from './components/LangSwitcher';
import { SavedToast } from './components/SavedToast';
import { getLang, setLang as storeLang, tr, type Lang } from './lib/i18n';

// Chaque outil est chargé à la demande pour que l'accueil s'affiche vite
const MergeTool = lazy(() => import('./tools/MergeTool').then((m) => ({ default: m.MergeTool })));
const SplitTool = lazy(() => import('./tools/SplitTool').then((m) => ({ default: m.SplitTool })));
const WordTool = lazy(() => import('./tools/WordTool').then((m) => ({ default: m.WordTool })));

interface ToolInfo {
  path: string;
  title: string;
  description: string;
  icon: string;
  color: string;
}

const getTools = (): ToolInfo[] => [
  { path: 'fusionner', title: tr('Fusionner PDF', 'Merge PDF'), description: tr('Combinez plusieurs PDF et placez chaque page où vous voulez.', 'Combine several PDFs and place every page exactly where you want.'), icon: '⧉', color: '#e5322d' },
  { path: 'diviser', title: tr('Diviser PDF', 'Split PDF'), description: tr('Séparez un PDF en plusieurs fichiers, par plages ou page par page.', 'Split a PDF into several files, by page ranges or page by page.'), icon: '✂', color: '#e5932d' },
  { path: 'pdf-en-word', title: tr('PDF en Word', 'PDF to Word'), description: tr('Transformez un PDF en document modifiable (.docx), à ouvrir dans Word ou LibreOffice.', 'Turn a PDF into an editable document (.docx) that opens in Word or LibreOffice.'), icon: 'W', color: '#2d7be5' },
];

const getSoon = () => [
  tr('Word en PDF', 'Word to PDF'),
  tr('Compresser PDF', 'Compress PDF'),
  tr('PDF en JPG', 'PDF to JPG'),
  tr('JPG en PDF', 'JPG to PDF'),
  tr('Pivoter PDF', 'Rotate PDF'),
  tr('Numéroter les pages', 'Add page numbers'),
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
      <h1>{tr('Tous vos outils PDF, gratuits', 'All your PDF tools, for free')}</h1>
      <p className="lead">
        {tr(
          'Fusionnez, divisez et convertissez vos PDF en quelques clics. Sans inscription, et sans envoyer vos fichiers sur un serveur.',
          'Merge, split and convert your PDFs in a few clicks. No sign-up, and your files are never sent to a server.',
        )}
      </p>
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

export function App() {
  const route = useRoute();
  const [lang, setLangState] = useState<Lang>(getLang());
  const changeLang = (l: Lang) => {
    storeLang(l);
    setLangState(l);
  };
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
    default:
      page = <Home />;
  }
  return (
    <>
      <header className="topbar">
        <a href="#/" className="logo">
          <span className="logo-mark">PDF</span> Ultimate PDF
        </a>
        <nav>
          {getTools().map((t) => (
            <a key={t.path} href={`#/${t.path}`} className={route === t.path ? 'active' : ''}>
              {t.title}
            </a>
          ))}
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
          'Ultimate PDF · gratuit et open source · vos fichiers restent sur votre appareil',
          'Ultimate PDF · free and open source · your files stay on your device',
        )}
      </footer>
    </>
  );
}
