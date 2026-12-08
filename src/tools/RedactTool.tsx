import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { Dropzone } from '../components/Dropzone';
import { MaskIcon } from '../components/Icons';
import { baseName, downloadBlob } from '../lib/files';
import { tr } from '../lib/i18n';
import { openPdf, renderPage, type PdfDoc } from '../lib/pdfjs';
import { PATTERNS, findInBoxes, pageText, type TextBox } from '../lib/pdftext';
import type { Area } from '../lib/redact';

const VIEW_W = 720;

interface PageView {
  url: string;
  boxes: TextBox[];
  width: number;
  height: number;
}

export function RedactTool() {
  const [file, setFile] = useState<File | null>(null);
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [doc, setDoc] = useState<PdfDoc | null>(null);
  const [n, setN] = useState(1);
  const [view, setView] = useState<PageView | null>(null);
  const [areas, setAreas] = useState<Map<number, Area[]>>(new Map());
  const [history, setHistory] = useState<Map<number, Area[]>[]>([]);
  const [query, setQuery] = useState('');
  const [terms, setTerms] = useState<string[]>([]);
  const [allPages, setAllPages] = useState(false);
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const texts = useRef(new Map<number, TextBox[]>());
  const overlay = useRef<HTMLDivElement>(null);

  useEffect(() => () => void doc?.loadingTask.destroy(), [doc]);

  // Affiche la page courante
  useEffect(() => {
    if (!doc) return;
    let stop = false;
    (async () => {
      const [img, t] = await Promise.all([renderPage(doc, n, VIEW_W * 2, 'image/jpeg'), pageText(doc, n)]);
      texts.current.set(n, t.boxes);
      if (!stop) setView({ url: img.url, ...t });
    })().catch((e) => setError((e as Error).message));
    return () => {
      stop = true;
    };
  }, [doc, n]);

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
      texts.current.clear();
      setFile(list[0]);
      setBytes(b);
      setDoc(d);
      setN(1);
      setAreas(new Map());
      setHistory([]);
      setTerms([]);
      setResult(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const change = (fn: (m: Map<number, Area[]>) => void) => {
    setHistory((h) => [...h.slice(-30), areas]);
    const next = new Map([...areas].map(([k, v]) => [k, [...v]]));
    fn(next);
    setAreas(next);
    setResult(null);
  };
  const addArea = (page: number, a: Area) => change((m) => m.set(page, [...(m.get(page) ?? []), a]));
  const undo = () => {
    if (!history.length) return;
    setAreas(history[history.length - 1]);
    setHistory(history.slice(0, -1));
    setResult(null);
  };

  const textsOf = async (p: number) => {
    if (!texts.current.has(p) && doc) texts.current.set(p, (await pageText(doc, p)).boxes);
    return texts.current.get(p)!;
  };

  /** Noircit toutes les occurrences d'un texte ou d'un motif, sur toutes les pages. */
  const blackenAll = async (what: string | RegExp, label: string) => {
    if (!doc) return;
    setBusy(tr('Recherche…', 'Searching…'));
    setInfo(null);
    try {
      const found = new Map<number, TextBox[]>();
      let count = 0;
      for (let p = 1; p <= doc.numPages; p++) {
        setProgress({ done: p, total: doc.numPages });
        const hits = findInBoxes(await textsOf(p), what);
        if (hits.length) found.set(p, hits);
        count += hits.length;
      }
      if (count) {
        change((m) => found.forEach((hits, p) => m.set(p, [...(m.get(p) ?? []), ...hits.map(({ x, y, w, h }) => ({ x, y, w, h: h * 1.25 }))])));
        if (typeof what === 'string') setTerms((t) => [...new Set([...t, what.trim()])]);
        else setTerms((t) => [...new Set([...t, ...[...found.values()].flat().map((b) => b.str)])]);
      }
      setInfo(count ? tr(`${label} : ${count} zone(s) noircie(s) sur ${found.size} page(s).`, `${label}: ${count} area(s) blacked out on ${found.size} page(s).`) : tr(`${label} : rien trouvé.`, `${label}: nothing found.`));
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  const point = (e: RPointerEvent) => {
    const r = overlay.current!.getBoundingClientRect();
    const s = view!.width / r.width;
    return { x: (e.clientX - r.left) * s, y: (e.clientY - r.top) * s };
  };

  const save = async () => {
    if (!bytes || !file) return;
    setBusy(tr('Caviardage…', 'Redacting…'));
    setError(null);
    try {
      const { redactPdf, stillPresent } = await import('../lib/redact');
      const out = await redactPdf(bytes, areas, { allPages }, (d, t) => setProgress({ done: d, total: t }));
      setBusy(tr('Vérification…', 'Checking…'));
      const left = await stillPresent(out, terms);
      setResult(
        left.length
          ? { ok: false, text: tr(`Attention : encore lisible dans le fichier : ${left.join(', ')}. Ajoutez des zones ou cochez « toutes les pages en image ».`, `Warning: still readable in the file: ${left.join(', ')}. Add areas or tick "all pages as images".`) }
          : { ok: true, text: terms.length ? tr('Vérifié : aucun des textes recherchés n’est plus lisible dans le fichier.', 'Checked: none of the searched texts can be read in the file anymore.') : tr('Document caviardé.', 'Document redacted.') },
      );
      await downloadBlob(out, `${baseName(file.name)}-caviarde.pdf`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  if (!file || !doc) {
    return (
      <section className="tool">
        <span className="tool-badge"><MaskIcon size={18} /> {tr('Espace RH', 'HR space')}</span>
        <h1>{tr('Caviarder un document', 'Redact a document')}</h1>
        <p className="lead">
          {tr(
            'Noircissez définitivement les informations à ne pas transmettre : noms, salaires, n° de sécurité sociale, adresses… Le texte sous les zones noires est vraiment supprimé, pas seulement caché.',
            'Permanently black out information that must not be shared: names, salaries, social security numbers, addresses… The text under the black areas is really deleted, not just hidden.',
          )}
        </p>
        <Dropzone onFiles={load} />
        {error && <p className="error">{error}</p>}
        <p className="privacy">🔒 {tr('Tout se fait sur votre ordinateur : le document n’est envoyé nulle part.', 'Everything happens on your computer: the document is never sent anywhere.')}</p>
      </section>
    );
  }

  const here = areas.get(n) ?? [];
  const total = [...areas.values()].reduce((s, a) => s + a.length, 0);
  const scale = view ? VIEW_W / view.width : 1;
  const rect = drag && { x: Math.min(drag.x0, drag.x1), y: Math.min(drag.y0, drag.y1), w: Math.abs(drag.x1 - drag.x0), h: Math.abs(drag.y1 - drag.y0) };

  return (
    <section className="tool tool-wide">
      <div className="workspace">
        <div className="main-col">
          <p className="hint">{tr('Cliquez sur un mot pour le noircir, ou tracez un rectangle à la souris (photo, signature, tableau…).', 'Click a word to black it out, or draw a rectangle with the mouse (photo, signature, table…).')}</p>
          <div className="pager">
            <button className="btn" type="button" disabled={n <= 1} onClick={() => setN(n - 1)}>‹</button>
            <span>Page {n} / {doc.numPages}</span>
            <button className="btn" type="button" disabled={n >= doc.numPages} onClick={() => setN(n + 1)}>›</button>
            {[...areas.entries()].filter(([, a]) => a.length).length > 0 && (
              <span className="muted small">
                {tr('Pages caviardées : ', 'Redacted pages: ')}
                {[...areas.entries()].filter(([, a]) => a.length).map(([p]) => p).sort((a, b) => a - b).map((p) => (
                  <button key={p} type="button" className={`page-chip${p === n ? ' active' : ''}`} onClick={() => setN(p)}>{p}</button>
                ))}
              </span>
            )}
          </div>
          {view && (
            <div className="slip-preview redact-view" style={{ width: VIEW_W, height: view.height * scale }}>
              <img src={view.url} alt="" draggable={false} />
              <div
                ref={overlay}
                className="redact-layer"
                onPointerDown={(e) => {
                  if ((e.target as HTMLElement).closest('.slip-box, .redact-box')) return;
                  const p = point(e);
                  (e.target as HTMLElement).setPointerCapture(e.pointerId);
                  setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
                }}
                onPointerMove={(e) => drag && setDrag({ ...drag, ...((p) => ({ x1: p.x, y1: p.y }))(point(e)) })}
                onPointerUp={() => {
                  if (rect && rect.w > 3 && rect.h > 3) addArea(n, rect);
                  setDrag(null);
                }}
              >
                {view.boxes.map((b, i) => (
                  <button
                    key={i}
                    type="button"
                    className="slip-box"
                    title={b.str}
                    style={{ left: b.x * scale - 1, top: b.y * scale - 1, width: b.w * scale + 2, height: b.h * 1.25 * scale + 2 }}
                    onClick={() => addArea(n, { x: b.x, y: b.y, w: b.w, h: b.h * 1.25 })}
                  />
                ))}
                {here.map((a, i) => (
                  <button
                    key={`r${i}`}
                    type="button"
                    className="redact-box"
                    title={tr('Cliquer pour retirer cette zone', 'Click to remove this area')}
                    style={{ left: a.x * scale, top: a.y * scale, width: a.w * scale, height: a.h * scale }}
                    onClick={() => change((m) => m.set(n, (m.get(n) ?? []).filter((_, k) => k !== i)))}
                  />
                ))}
                {rect && <div className="redact-box drawing" style={{ left: rect.x * scale, top: rect.y * scale, width: rect.w * scale, height: rect.h * scale }} />}
              </div>
            </div>
          )}
        </div>

        <aside className="side-col">
          <h2>{tr('Caviarder', 'Redact')}</h2>
          <div className="file-info">
            <div className="file-name" title={file.name}>{file.name}</div>
            <div className="muted small">{doc.numPages} page{doc.numPages > 1 ? 's' : ''}</div>
          </div>
          <form
            className="field"
            onSubmit={(e) => {
              e.preventDefault();
              if (query.trim()) void blackenAll(query, `« ${query.trim()} »`);
            }}
          >
            {tr('Noircir un mot partout', 'Black out a word everywhere')}
            <div className="row">
              <input className="grow" value={query} placeholder={tr('Ex. : Dupont', 'E.g.: Smith')} onChange={(e) => setQuery(e.target.value)} />
              <button className="btn" type="submit" disabled={!query.trim() || !!busy}>{tr('Noircir', 'Black out')}</button>
            </div>
          </form>
          <div className="field">
            {tr('Données personnelles courantes', 'Common personal data')}
            <div className="quick">
              <button className="btn" type="button" disabled={!!busy} onClick={() => blackenAll(PATTERNS.secu, tr('N° de sécurité sociale', 'Social security no.'))}>{tr('N° de sécu', 'Social security no.')}</button>
              <button className="btn" type="button" disabled={!!busy} onClick={() => blackenAll(PATTERNS.email, tr('E-mails', 'E-mails'))}>{tr('E-mails', 'E-mails')}</button>
              <button className="btn" type="button" disabled={!!busy} onClick={() => blackenAll(PATTERNS.phone, tr('Téléphones', 'Phone numbers'))}>{tr('Téléphones', 'Phones')}</button>
              <button className="btn" type="button" disabled={!!busy} onClick={() => blackenAll(PATTERNS.iban, 'IBAN')}>IBAN</button>
            </div>
          </div>
          {info && <p className="muted small">{info}</p>}
          <div className="row">
            <button className="btn grow" type="button" disabled={!history.length} onClick={undo}>↶ {tr('Annuler', 'Undo')}</button>
            <button className="btn grow" type="button" disabled={!total} onClick={() => change((m) => m.clear())}>{tr('Tout retirer', 'Remove all')}</button>
          </div>
          <label className="check">
            <input type="checkbox" checked={allPages} onChange={(e) => setAllPages(e.target.checked)} />
            <span>{tr('Transformer toutes les pages en image (sécurité maximale)', 'Turn every page into an image (maximum safety)')}</span>
          </label>
          <p className="muted small">{total} {tr(total > 1 ? 'zones noircies' : 'zone noircie', total > 1 ? 'areas blacked out' : 'area blacked out')}</p>
          {busy && (
            <div className="progress">
              <div className="bar" style={{ width: progress?.total ? `${(progress.done / progress.total) * 100}%` : '5%' }} />
              <span>{busy} {progress?.total ? `${progress.done} / ${progress.total}` : ''}</span>
            </div>
          )}
          {error && <p className="error">{error}</p>}
          {result && <p className={result.ok ? 'ok' : 'error'}>{result.ok ? '✅ ' : '⚠️ '}{result.text}</p>}
          <button className="btn btn-primary btn-big btn-block" type="button" disabled={!!busy || (!total && !allPages)} onClick={save}>
            {tr('Caviarder et télécharger', 'Redact and download')}
          </button>
          <button className="btn btn-ghost" type="button" onClick={() => { setFile(null); setDoc(null); setView(null); }}>{tr('Changer de fichier', 'Change file')}</button>
          <details className="note">
            <summary>{tr('Bon à savoir', 'Good to know')}</summary>
            <p>
              {tr(
                'Les pages qui contiennent une zone noire sont transformées en image : le texte de ces pages ne peut plus être sélectionné. Les autres pages restent intactes. Les propriétés du fichier (auteur, titre) sont effacées.',
                'Pages with a black area are turned into images: their text can no longer be selected. Other pages stay intact. File properties (author, title) are cleared.',
              )}
            </p>
          </details>
        </aside>
      </div>
    </section>
  );
}
