import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { Dropzone } from '../components/Dropzone';
import { PenIcon } from '../components/Icons';
import { baseName, downloadBlob, uid } from '../lib/files';
import { tr } from '../lib/i18n';
import { openPdf, renderPage, type PdfDoc } from '../lib/pdfjs';
import type { Placement } from '../lib/sign';

const VIEW_W = 720;
const STORE_KEY = 'signature';

interface Sig {
  url: string;
  ratio: number;
}

const INKS: { id: string; css: string; rgb: [number, number, number]; label: () => string }[] = [
  { id: 'blue', css: '#1a2f8a', rgb: [0.1, 0.18, 0.54], label: () => tr('Bleu', 'Blue') },
  { id: 'black', css: '#111111', rgb: [0.07, 0.07, 0.07], label: () => tr('Noir', 'Black') },
];

const FONTS = [
  "'Segoe Script', 'Brush Script MT', cursive",
  "'Lucida Handwriting', 'Apple Chancery', cursive",
  "'Ink Free', 'Bradley Hand', cursive",
  "'Brush Script MT', 'Snell Roundhand', cursive",
];

/** Zone où l'on dessine sa signature à la souris, au doigt ou au stylet. */
function Pad({ ink, onChange }: { ink: string; onChange: (c: HTMLCanvasElement | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const drawn = useRef(false);
  const pos = (e: RPointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * ref.current!.width, y: ((e.clientY - r.top) / r.height) * ref.current!.height };
  };
  const clear = () => {
    const c = ref.current!;
    c.getContext('2d')!.clearRect(0, 0, c.width, c.height);
    drawn.current = false;
    onChange(null);
  };
  return (
    <div className="pad-wrap">
      <canvas
        ref={ref}
        className="pad"
        width={800}
        height={300}
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          last.current = pos(e);
        }}
        onPointerMove={(e) => {
          if (!last.current) return;
          const p = pos(e);
          const ctx = ref.current!.getContext('2d')!;
          ctx.strokeStyle = ink;
          ctx.lineWidth = 5;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(last.current.x, last.current.y);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
          last.current = p;
          drawn.current = true;
        }}
        onPointerUp={() => {
          last.current = null;
          if (drawn.current) onChange(ref.current);
        }}
      />
      <span className="pad-line" />
      <button className="btn btn-ghost pad-clear" type="button" onClick={clear}>{tr('Effacer', 'Clear')}</button>
    </div>
  );
}

export function SignTool() {
  const [file, setFile] = useState<File | null>(null);
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [doc, setDoc] = useState<PdfDoc | null>(null);
  const [n, setN] = useState(1);
  const [view, setView] = useState<{ url: string; width: number; height: number } | null>(null);
  const [tab, setTab] = useState<'draw' | 'type' | 'import'>('draw');
  const [ink, setInk] = useState('blue');
  const [name, setName] = useState('');
  const [font, setFont] = useState(0);
  const [padCanvas, setPadCanvas] = useState<HTMLCanvasElement | null>(null);
  const [sig, setSig] = useState<Sig | null>(() => {
    try {
      const s = localStorage.getItem(STORE_KEY);
      return s ? (JSON.parse(s) as Sig) : null;
    } catch {
      return null;
    }
  });
  const [remember, setRemember] = useState(() => !!sig);
  const [items, setItems] = useState<Placement[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [tool, setTool] = useState<'signature' | 'text' | null>('signature');
  const [mention, setMention] = useState(() => tr(`Lu et approuvé, le ${new Date().toLocaleDateString('fr-FR')}`, `Read and approved, ${new Date().toLocaleDateString('en-GB')}`));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const layer = useRef<HTMLDivElement>(null);
  const action = useRef<{ id: string; mode: 'move' | 'resize'; dx: number; dy: number } | null>(null);
  const inkColor = INKS.find((i) => i.id === ink)!;

  useEffect(() => () => void doc?.loadingTask.destroy(), [doc]);
  useEffect(() => {
    if (!doc) return;
    let stop = false;
    renderPage(doc, n, VIEW_W * 2, 'image/jpeg')
      .then(async (img) => {
        const page = await doc.getPage(n);
        const vp = page.getViewport({ scale: 1 });
        if (!stop) setView({ url: img.url, width: vp.width, height: vp.height });
      })
      .catch((e) => setError((e as Error).message));
    return () => {
      stop = true;
    };
  }, [doc, n]);

  // Mémorise (ou oublie) la signature sur cet ordinateur
  useEffect(() => {
    try {
      if (remember && sig) localStorage.setItem(STORE_KEY, JSON.stringify(sig));
      else localStorage.removeItem(STORE_KEY);
    } catch {
      /* stockage indisponible */
    }
  }, [remember, sig]);

  const load = async (list: File[]) => {
    setError(null);
    try {
      const b = new Uint8Array(await list[0].arrayBuffer());
      let d: PdfDoc;
      try {
        d = await openPdf(b);
      } catch (e) {
        throw new Error((e as Error)?.name === 'PasswordException' ? tr('Ce PDF est protégé par un mot de passe.', 'This PDF is password-protected.') : tr("Ce fichier n'est pas un PDF valide.", 'This file is not a valid PDF.'));
      }
      setFile(list[0]);
      setBytes(b);
      setDoc(d);
      setN(d.numPages); // on signe souvent la dernière page
      setItems([]);
      setDone(false);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const makeSig = async () => {
    const { cleanSignature } = await import('../lib/sign');
    let res: Sig | null = null;
    if (tab === 'draw' && padCanvas) res = await cleanSignature(padCanvas, false);
    if (tab === 'type' && name.trim()) {
      const c = document.createElement('canvas');
      c.width = 1200;
      c.height = 300;
      const ctx = c.getContext('2d')!;
      ctx.font = `120px ${FONTS[font]}`;
      ctx.fillStyle = inkColor.css;
      ctx.textBaseline = 'middle';
      ctx.fillText(name.trim(), 20, 150, 1160);
      res = await cleanSignature(c, false);
    }
    if (res) {
      setSig(res);
      setTool('signature');
    }
  };

  const importSig = async (f: File) => {
    try {
      const { cleanSignature } = await import('../lib/sign');
      const bmp = await createImageBitmap(f);
      const scale = Math.min(1, 1200 / bmp.width);
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * scale);
      c.height = Math.round(bmp.height * scale);
      c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
      const res = await cleanSignature(c, true);
      if (!res) throw new Error(tr('aucun tracé trouvé', 'no stroke found'));
      setSig(res);
      setTool('signature');
    } catch (e) {
      setError(tr('Image illisible : ', 'Unreadable image: ') + (e as Error).message);
    }
  };

  const toPt = (e: RPointerEvent) => {
    const r = layer.current!.getBoundingClientRect();
    const s = view!.width / r.width;
    return { x: (e.clientX - r.left) * s, y: (e.clientY - r.top) * s };
  };

  const place = (e: RPointerEvent) => {
    if (!view || !tool || (e.target as HTMLElement).closest('.placed')) return;
    const p = toPt(e);
    let it: Placement;
    if (tool === 'signature') {
      if (!sig) return;
      const w = Math.min(160, view.width * 0.35);
      const h = w / sig.ratio;
      it = { id: uid('pl'), page: n, kind: 'signature', x: p.x - w / 2, y: p.y - h / 2, w, h };
    } else {
      const h = 14;
      const w = Math.max(40, mention.length * h * 0.5);
      it = { id: uid('pl'), page: n, kind: 'text', x: p.x, y: p.y - h / 2, w, h, text: mention };
    }
    setItems((l) => [...l, it]);
    setSelected(it.id);
    setDone(false);
  };

  const onMove = (e: RPointerEvent) => {
    const a = action.current;
    if (!a) return;
    const p = toPt(e);
    setItems((l) =>
      l.map((it) => {
        if (it.id !== a.id) return it;
        if (a.mode === 'move') return { ...it, x: p.x - a.dx, y: p.y - a.dy };
        const w = Math.max(20, p.x - it.x);
        const h = it.kind === 'signature' ? w / (it.w / it.h) : Math.max(6, (w / it.w) * it.h);
        return { ...it, w, h };
      }),
    );
  };

  const save = async () => {
    if (!bytes || !file) return;
    setBusy(true);
    setError(null);
    try {
      const { signPdf } = await import('../lib/sign');
      const out = await signPdf(bytes, sig?.url ?? null, items, inkColor.rgb);
      await downloadBlob(out, `${baseName(file.name)}-signe.pdf`);
      setDone(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const signatureMaker = (
    <div className="sig-maker">
      <div className="tabs">
        <button type="button" className={tab === 'draw' ? 'active' : ''} onClick={() => setTab('draw')}>{tr('Dessiner', 'Draw')}</button>
        <button type="button" className={tab === 'type' ? 'active' : ''} onClick={() => setTab('type')}>{tr('Écrire', 'Type')}</button>
        <button type="button" className={tab === 'import' ? 'active' : ''} onClick={() => setTab('import')}>{tr('Importer', 'Import')}</button>
      </div>
      {tab === 'draw' && <Pad ink={inkColor.css} onChange={setPadCanvas} />}
      {tab === 'type' && (
        <>
          <input className="sig-name" value={name} placeholder={tr('Votre nom', 'Your name')} onChange={(e) => setName(e.target.value)} />
          <div className="font-choices">
            {FONTS.map((f, i) => (
              <button key={f} type="button" className={font === i ? 'active' : ''} style={{ fontFamily: f, color: inkColor.css }} onClick={() => setFont(i)}>
                {name.trim() || tr('Signature', 'Signature')}
              </button>
            ))}
          </div>
        </>
      )}
      {tab === 'import' && (
        <label className="btn">
          {tr('Choisir une image de signature (PNG, JPG)', 'Choose a signature image (PNG, JPG)')}
          <input type="file" hidden accept="image/png,image/jpeg,.png,.jpg,.jpeg" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importSig(f); e.target.value = ''; }} />
        </label>
      )}
      <div className="row">
        <div className="tabs grow">
          {INKS.map((i) => <button key={i.id} type="button" className={ink === i.id ? 'active' : ''} onClick={() => setInk(i.id)}>{i.label()}</button>)}
        </div>
        {tab !== 'import' && (
          <button className="btn btn-primary" type="button" disabled={tab === 'draw' ? !padCanvas : !name.trim()} onClick={makeSig}>
            {tr('Valider', 'Use it')}
          </button>
        )}
      </div>
    </div>
  );

  if (!file || !doc) {
    return (
      <section className="tool">
        <span className="tool-badge"><PenIcon size={18} /> {tr('Espace RH', 'HR space')}</span>
        <h1>{tr('Signer un PDF', 'Sign a PDF')}</h1>
        <p className="lead">{tr('Dessinez, écrivez ou importez votre signature, puis placez-la où vous voulez sur le document.', 'Draw, type or import your signature, then place it anywhere on the document.')}</p>
        <Dropzone onFiles={load} />
        {error && <p className="error">{error}</p>}
        <p className="privacy">🔒 {tr('Le document et votre signature restent sur votre ordinateur.', 'The document and your signature stay on your computer.')}</p>
      </section>
    );
  }

  const scale = view ? VIEW_W / view.width : 1;
  const sel = items.find((i) => i.id === selected);
  const count = items.length;

  return (
    <section className="tool tool-wide">
      <div className="workspace">
        <div className="main-col">
          <p className="hint">
            {tool === 'signature'
              ? tr('Cliquez sur la page pour poser votre signature. Faites-la glisser pour la déplacer, et tirez le coin pour l’agrandir.', 'Click on the page to place your signature. Drag it to move it, and pull the corner to resize it.')
              : tr('Cliquez sur la page pour poser la mention.', 'Click on the page to place the text.')}
          </p>
          <div className="pager">
            <button className="btn" type="button" disabled={n <= 1} onClick={() => setN(n - 1)}>‹</button>
            <span>Page {n} / {doc.numPages}</span>
            <button className="btn" type="button" disabled={n >= doc.numPages} onClick={() => setN(n + 1)}>›</button>
          </div>
          {view && (
            <div className="slip-preview" style={{ width: VIEW_W, height: view.height * scale }}>
              <img src={view.url} alt="" draggable={false} />
              <div
                ref={layer}
                className={`sign-layer${tool && (tool === 'text' || sig) ? ' placing' : ''}`}
                onPointerDown={place}
                onPointerMove={onMove}
                onPointerUp={() => (action.current = null)}
              >
                {items.filter((i) => i.page === n).map((it) => (
                  <div
                    key={it.id}
                    className={`placed${selected === it.id ? ' selected' : ''}`}
                    style={{ left: it.x * scale, top: it.y * scale, width: it.w * scale, height: it.h * scale }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      (layer.current as HTMLElement).setPointerCapture(e.pointerId);
                      const p = toPt(e);
                      setSelected(it.id);
                      action.current = { id: it.id, mode: (e.target as HTMLElement).classList.contains('handle') ? 'resize' : 'move', dx: p.x - it.x, dy: p.y - it.y };
                    }}
                  >
                    {it.kind === 'signature' && sig ? (
                      <img src={sig.url} alt="" draggable={false} />
                    ) : (
                      <span className="placed-text" style={{ fontSize: it.h * 0.72 * scale, color: inkColor.css }}>{it.text}</span>
                    )}
                    <span className="handle" />
                    <button className="placed-remove" type="button" title={tr('Retirer', 'Remove')} onPointerDown={(e) => e.stopPropagation()} onClick={() => setItems((l) => l.filter((x) => x.id !== it.id))}>✕</button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <aside className="side-col">
          <h2>{tr('Signer', 'Sign')}</h2>
          <div className="field">
            <span>{tr('1. Votre signature', '1. Your signature')}</span>
            {sig ? (
              <div className="sig-ready">
                <img src={sig.url} alt={tr('Signature', 'Signature')} />
                <button className="btn btn-ghost" type="button" onClick={() => setSig(null)}>{tr('Changer', 'Change')}</button>
              </div>
            ) : (
              signatureMaker
            )}
            {sig && (
              <label className="check"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> <span>{tr('Mémoriser ma signature sur cet ordinateur', 'Remember my signature on this computer')}</span></label>
            )}
          </div>
          <div className="field">
            <span>{tr('2. Placer sur la page', '2. Place on the page')}</span>
            <div className="tabs">
              <button type="button" className={tool === 'signature' ? 'active' : ''} disabled={!sig} onClick={() => setTool('signature')}>{tr('Signature', 'Signature')}</button>
              <button type="button" className={tool === 'text' ? 'active' : ''} onClick={() => setTool('text')}>{tr('Mention / date', 'Text / date')}</button>
            </div>
            {tool === 'text' && <input value={mention} onChange={(e) => setMention(e.target.value)} />}
            {sel?.kind === 'text' && (
              <input
                value={sel.text}
                aria-label={tr('Texte de la mention sélectionnée', 'Selected text')}
                onChange={(e) => setItems((l) => l.map((x) => (x.id === sel.id ? { ...x, text: e.target.value, w: Math.max(40, e.target.value.length * x.h * 0.5) } : x)))}
              />
            )}
          </div>
          <p className="muted small">
            {count} {tr(count > 1 ? 'élément(s) posé(s)' : 'élément posé', count > 1 ? 'items placed' : 'item placed')}
            {count > 0 && ` · ${tr('pages', 'pages')} ${[...new Set(items.map((i) => i.page))].sort((a, b) => a - b).join(', ')}`}
          </p>
          {error && <p className="error">{error}</p>}
          {done && <p className="ok">✅ {tr('Document signé.', 'Document signed.')}</p>}
          <button className="btn btn-primary btn-big btn-block" type="button" disabled={busy || !count} onClick={save}>
            {busy ? tr('Enregistrement…', 'Saving…') : tr('Signer et télécharger', 'Sign and download')}
          </button>
          <button className="btn btn-ghost" type="button" onClick={() => { setFile(null); setDoc(null); setView(null); }}>{tr('Changer de fichier', 'Change file')}</button>
          <details className="note">
            <summary>{tr('Bon à savoir', 'Good to know')}</summary>
            <p>
              {tr(
                'Il s’agit d’une signature « simple » (image de votre signature posée sur le document), suffisante pour la plupart des documents internes, attestations et courriers. Pour un contrat qui exige une signature électronique avancée ou qualifiée (certificat), passez par un service spécialisé.',
                'This is a "simple" signature (an image of your signature placed on the document), enough for most internal documents, certificates and letters. For a contract that requires an advanced or qualified electronic signature (certificate), use a dedicated service.',
              )}
            </p>
          </details>
        </aside>
      </div>
    </section>
  );
}
