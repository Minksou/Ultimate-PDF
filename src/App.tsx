import { lazy, Suspense, useEffect, useState } from 'react';
import { UpdateBanner } from './components/UpdateBanner';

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

export const TOOLS: ToolInfo[] = [
  { path: 'fusionner', title: 'Fusionner PDF', description: 'Combinez plusieurs PDF et placez chaque page où vous voulez.', icon: '⧉', color: '#e5322d' },
  { path: 'diviser', title: 'Diviser PDF', description: 'Séparez un PDF en plusieurs fichiers, par plages ou page par page.', icon: '✂', color: '#e5932d' },
  { path: 'pdf-en-word', title: 'PDF en Word', description: 'Transformez un PDF en document Word (.docx) modifiable.', icon: 'W', color: '#2d7be5' },
];

const SOON = ['Word en PDF', 'Compresser PDF', 'PDF en JPG', 'JPG en PDF', 'Pivoter PDF', 'Numéroter les pages'];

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
      <h1>Tous vos outils PDF, gratuits</h1>
      <p className="lead">Fusionnez, divisez et convertissez vos PDF en quelques clics. Sans inscription, et sans envoyer vos fichiers sur un serveur.</p>
      <div className="tool-cards">
        {TOOLS.map((t) => (
          <a key={t.path} className="tool-card" href={`#/${t.path}`}>
            <span className="tool-icon" style={{ background: t.color }}>{t.icon}</span>
            <h2>{t.title}</h2>
            <p>{t.description}</p>
          </a>
        ))}
        {SOON.map((s) => (
          <div key={s} className="tool-card soon">
            <span className="tool-icon">…</span>
            <h2>{s}</h2>
            <p>Bientôt disponible</p>
          </div>
        ))}
      </div>
    </section>
  );
}

export function App() {
  const route = useRoute();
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
          {TOOLS.map((t) => (
            <a key={t.path} href={`#/${t.path}`} className={route === t.path ? 'active' : ''}>
              {t.title}
            </a>
          ))}
        </nav>
      </header>
      <UpdateBanner />
      <main key={route}>
        <Suspense fallback={<p className="empty">Chargement…</p>}>{page}</Suspense>
      </main>
      <footer className="footer">
        Ultimate PDF · gratuit et open source · vos fichiers restent sur votre appareil
      </footer>
    </>
  );
}
