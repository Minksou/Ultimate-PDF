import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Dropzone } from '../components/Dropzone';
import { PageThumb } from '../components/PageThumb';
import { baseName, colorFor, downloadBlob, downloadZip, uid, type LoadedPdf } from '../lib/files';
import { loadPdf } from '../lib/load';
import { buildPdf, parseRanges } from '../lib/pages';
import { useThumbs } from '../lib/useThumbs';

type Mode = 'ranges' | 'each' | 'manual';

interface Group {
  id: string;
  name: string;
  /** Pages (base 1) dans l'ordre où elles apparaîtront. */
  pages: number[];
  color: string;
}

interface OutputFile {
  name: string;
  bytes: Uint8Array;
  pages: number;
}

function rangesFromCuts(cuts: Set<number>, pageCount: number) {
  const parts: string[] = [];
  let start = 1;
  for (let p = 1; p <= pageCount; p++) {
    if (cuts.has(p) || p === pageCount) {
      parts.push(start === p ? `${p}` : `${start}-${p}`);
      start = p + 1;
    }
  }
  return parts.join(', ');
}

function compactList(pages: number[]) {
  const out: string[] = [];
  for (let i = 0; i < pages.length; ) {
    let j = i;
    while (j + 1 < pages.length && pages[j + 1] === pages[j] + 1) j++;
    out.push(j > i ? `${pages[i]}-${pages[j]}` : `${pages[i]}`);
    i = j + 1;
  }
  return out.join(', ');
}

export function SplitTool() {
  const [file, setFile] = useState<LoadedPdf | null>(null);
  const [mode, setMode] = useState<Mode>('ranges');
  const [ranges, setRanges] = useState('');
  const [everyN, setEveryN] = useState(1);
  const [groups, setGroups] = useState<Group[]>([]);
  const [activeGroup, setActiveGroup] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outputs, setOutputs] = useState<OutputFile[] | null>(null);
  const thumbs = useThumbs();

  // Les résultats affichés correspondent toujours au dernier réglage
  useEffect(() => setOutputs(null), [mode, ranges, everyN, groups]);

  const pageCount = file?.pageCount ?? 0;
  const stem = file ? baseName(file.name) : 'document';

  const load = async (list: File[]) => {
    setError(null);
    try {
      const f = await loadPdf(list[0], 0, thumbs.onThumb);
      setFile(f);
      setOutputs(null);
      const half = Math.ceil(f.pageCount / 2);
      setRanges(f.pageCount > 1 ? `1-${half}, ${half + 1 === f.pageCount ? half + 1 : `${half + 1}-${f.pageCount}`}` : '1');
      const g = { id: uid('grp'), name: 'Fichier 1', pages: [], color: colorFor(0) };
      setGroups([g]);
      setActiveGroup(g.id);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  // --- Mode « plages » ---
  const parsed = useMemo(() => parseRanges(ranges, pageCount), [ranges, pageCount]);
  const pageGroupInRanges = useMemo(() => {
    const m = new Map<number, number[]>();
    parsed.groups.forEach((g, gi) => g.forEach((p) => m.set(p, [...(m.get(p) ?? []), gi])));
    return m;
  }, [parsed]);
  const cuts = useMemo(() => {
    // Coupures visibles entre pages quand les plages sont simples et consécutives
    const s = new Set<number>();
    parsed.groups.forEach((g) => s.add(g[g.length - 1]));
    return s;
  }, [parsed]);
  const toggleCut = (afterPage: number) => {
    const next = new Set(cuts);
    if (next.has(afterPage)) next.delete(afterPage);
    else next.add(afterPage);
    setRanges(rangesFromCuts(next, pageCount));
  };

  // --- Mode « attribution manuelle » ---
  const addGroup = () => {
    const g = { id: uid('grp'), name: `Fichier ${groups.length + 1}`, pages: [], color: colorFor(groups.length) };
    setGroups((gs) => [...gs, g]);
    setActiveGroup(g.id);
  };
  const togglePage = (page: number) => {
    if (!activeGroup) return;
    setGroups((gs) =>
      gs.map((g) =>
        g.id !== activeGroup ? g : { ...g, pages: g.pages.includes(page) ? g.pages.filter((p) => p !== page) : [...g.pages, page] },
      ),
    );
  };
  const groupsOfPage = (page: number) => groups.filter((g) => g.pages.includes(page));
  const assignRemaining = () => {
    const used = new Set(groups.flatMap((g) => g.pages));
    const rest = Array.from({ length: pageCount }, (_, i) => i + 1).filter((p) => !used.has(p));
    if (!rest.length || !activeGroup) return;
    setGroups((gs) => gs.map((g) => (g.id === activeGroup ? { ...g, pages: [...g.pages, ...rest] } : g)));
  };

  const plan = (): { name: string; pages: number[] }[] => {
    const pad = (n: number) => String(n).padStart(String(pageCount).length, '0');
    if (mode === 'each') {
      const n = Math.max(1, everyN);
      const out: { name: string; pages: number[] }[] = [];
      for (let p = 1; p <= pageCount; p += n) {
        const pages = Array.from({ length: Math.min(n, pageCount - p + 1) }, (_, i) => p + i);
        const label = pages.length > 1 ? `pages-${pad(pages[0])}-${pad(pages[pages.length - 1])}` : `page-${pad(p)}`;
        out.push({ name: `${stem}-${label}.pdf`, pages });
      }
      return out;
    }
    if (mode === 'ranges') {
      return parsed.groups.map((g, i) => ({
        name: `${stem}-${i + 1}${g.length > 1 ? `-pages-${g[0]}-${g[g.length - 1]}` : `-page-${g[0]}`}.pdf`,
        pages: g,
      }));
    }
    return groups
      .filter((g) => g.pages.length)
      .map((g) => ({ name: `${(g.name.trim() || stem).replace(/[\\/:*?"<>|]/g, '_')}.pdf`, pages: g.pages }));
  };

  const run = async () => {
    if (!file) return;
    setError(null);
    const p = plan();
    if (mode === 'ranges' && parsed.error) return setError(parsed.error);
    if (!p.length) return setError('Aucune page à exporter : attribuez au moins une page à un fichier.');
    setBusy(true);
    try {
      const sources = new Map([[file.id, file.bytes]]);
      const out: OutputFile[] = [];
      const seen = new Map<string, number>();
      for (const item of p) {
        const bytes = await buildPdf(item.pages.map((n) => ({ fileId: file.id, pageIndex: n - 1 })), sources);
        let name = item.name;
        const k = seen.get(name) ?? 0;
        seen.set(name, k + 1);
        if (k) name = name.replace(/\.pdf$/, ` (${k + 1}).pdf`);
        out.push({ name, bytes, pages: item.pages.length });
      }
      setOutputs(out);
      if (out.length === 1) downloadBlob(out[0].bytes, out[0].name);
      else await downloadZip(out, `${stem}-divise.zip`);
    } catch (e) {
      setError('La division a échoué : ' + ((e as Error).message || 'erreur inconnue'));
    } finally {
      setBusy(false);
    }
  };

  if (!file) {
    return (
      <section className="tool">
        <h1>Diviser un PDF</h1>
        <p className="lead">
          Séparez un PDF en plusieurs fichiers : par plages de pages, page par page, ou en choisissant vous-même quelles
          pages vont dans quel fichier.
        </p>
        <Dropzone onFiles={load} />
        {error && <p className="error">{error}</p>}
        <p className="privacy">🔒 Vos fichiers ne quittent jamais votre ordinateur : tout est traité dans le navigateur.</p>
      </section>
    );
  }

  const pagesArr = Array.from({ length: pageCount }, (_, i) => i + 1);
  const outCount = mode === 'ranges' ? parsed.groups.length : mode === 'each' ? Math.ceil(pageCount / Math.max(1, everyN)) : groups.filter((g) => g.pages.length).length;

  return (
    <section className="tool tool-wide">
      <div className="workspace">
        <div className="main-col">
          <div className="toolbar">
            <span className="file-name">{file.name}</span>
            <span className="muted small">{pageCount} pages</span>
            <Dropzone compact onFiles={load} label="Changer de fichier" />
          </div>
          {mode === 'ranges' && <p className="hint">Cliquez sur les ciseaux entre deux pages pour couper, ou saisissez les plages à droite.</p>}
          {mode === 'manual' && <p className="hint">Choisissez un fichier à droite, puis cliquez sur les pages à y mettre. Une page peut aller dans plusieurs fichiers.</p>}
          <div className="grid">
            {pagesArr.map((p) => {
              let color: string | undefined;
              let badges: ReactNode = null;
              let selected = false;
              let dimmed = false;
              if (mode === 'ranges') {
                const gi = pageGroupInRanges.get(p);
                dimmed = !gi;
                color = gi ? colorFor(gi[0]) : undefined;
                badges = gi?.map((g) => <span key={g} className="badge" style={{ background: colorFor(g) }}>{g + 1}</span>);
              } else if (mode === 'each') {
                const gi = Math.floor((p - 1) / Math.max(1, everyN));
                color = colorFor(gi);
                badges = <span className="badge" style={{ background: color }}>{gi + 1}</span>;
              } else {
                const gs = groupsOfPage(p);
                dimmed = gs.length === 0;
                selected = gs.some((g) => g.id === activeGroup);
                color = selected ? groups.find((g) => g.id === activeGroup)?.color : gs[0]?.color;
                badges = gs.map((g) => (
                  <span key={g.id} className="badge" style={{ background: g.color }} title={g.name}>
                    {groups.indexOf(g) + 1}
                  </span>
                ));
              }
              return (
                <Fragment key={p}>
                  <PageThumb
                    src={thumbs.get(file.id, p - 1)}
                    color={color}
                    selected={selected}
                    dimmed={dimmed}
                    badges={badges}
                    label={`Page ${p}`}
                    onClick={mode === 'manual' ? () => togglePage(p) : undefined}
                  />
                  {mode === 'ranges' && p < pageCount && (
                    <button
                      type="button"
                      className={`cut${cuts.has(p) ? ' active' : ''}`}
                      title={cuts.has(p) ? 'Supprimer la coupure' : `Couper après la page ${p}`}
                      onClick={() => toggleCut(p)}
                    >
                      ✂
                    </button>
                  )}
                </Fragment>
              );
            })}
          </div>
        </div>

        <aside className="side-col">
          <h2>Diviser</h2>
          <div className="tabs" role="tablist">
            <button type="button" role="tab" aria-selected={mode === 'ranges'} className={mode === 'ranges' ? 'active' : ''} onClick={() => setMode('ranges')}>Par plages</button>
            <button type="button" role="tab" aria-selected={mode === 'each'} className={mode === 'each' ? 'active' : ''} onClick={() => setMode('each')}>Par lots</button>
            <button type="button" role="tab" aria-selected={mode === 'manual'} className={mode === 'manual' ? 'active' : ''} onClick={() => setMode('manual')}>Au choix</button>
          </div>

          {mode === 'ranges' && (
            <>
              <label className="field">
                <span>Plages de pages (une par fichier)</span>
                <input value={ranges} onChange={(e) => setRanges(e.target.value)} placeholder="ex. 1-3, 4, 5-fin" />
              </label>
              <p className="muted small">Séparez les fichiers par des virgules. « 5-fin » va jusqu'à la dernière page, « 6-2 » inverse l'ordre.</p>
              {parsed.error ? (
                <p className="error">{parsed.error}</p>
              ) : (
                <ul className="out-list">
                  {parsed.groups.map((g, i) => (
                    <li key={i}>
                      <span className="badge" style={{ background: colorFor(i) }}>{i + 1}</span>
                      {g.length > 1 ? `Pages ${g[0]} à ${g[g.length - 1]}` : `Page ${g[0]}`}
                      <span className="muted small"> ({g.length} p.)</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          {mode === 'each' && (
            <label className="field">
              <span>Nombre de pages par fichier</span>
              <input type="number" min={1} max={pageCount} value={everyN} onChange={(e) => setEveryN(Math.max(1, parseInt(e.target.value, 10) || 1))} />
            </label>
          )}

          {mode === 'manual' && (
            <>
              <ul className="group-list">
                {groups.map((g, i) => (
                  <li key={g.id} className={g.id === activeGroup ? 'active' : ''} onClick={() => setActiveGroup(g.id)} style={{ ['--accent' as string]: g.color }}>
                    <span className="badge" style={{ background: g.color }}>{i + 1}</span>
                    <div className="group-body">
                      <input
                        value={g.name}
                        onChange={(e) => setGroups((gs) => gs.map((x) => (x.id === g.id ? { ...x, name: e.target.value } : x)))}
                        aria-label="Nom du fichier"
                      />
                      <div className="muted small">
                        {g.pages.length ? `Pages : ${compactList(g.pages)}` : 'Aucune page pour l’instant'}
                      </div>
                    </div>
                    <div className="group-actions">
                      {g.pages.length > 1 && (
                        <button type="button" className="icon-btn" title="Trier les pages par numéro" onClick={(e) => { e.stopPropagation(); setGroups((gs) => gs.map((x) => (x.id === g.id ? { ...x, pages: [...x.pages].sort((a, b) => a - b) } : x))); }}>↕</button>
                      )}
                      {groups.length > 1 && (
                        <button type="button" className="icon-btn" title="Supprimer ce fichier" onClick={(e) => { e.stopPropagation(); setGroups((gs) => gs.filter((x) => x.id !== g.id)); if (activeGroup === g.id) setActiveGroup(groups.find((x) => x.id !== g.id)?.id ?? null); }}>✕</button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              <div className="row">
                <button type="button" className="btn" onClick={addGroup}>+ Nouveau fichier</button>
                <button type="button" className="btn btn-ghost" onClick={assignRemaining} title="Ajoute au fichier sélectionné toutes les pages qui ne sont dans aucun fichier">Pages restantes ici</button>
              </div>
              <p className="muted small">Les pages sont placées dans l'ordre où vous cliquez dessus.</p>
            </>
          )}

          {error && <p className="error">{error}</p>}
          <button className="btn btn-primary btn-big btn-block" type="button" disabled={busy || outCount === 0} onClick={run}>
            {busy ? 'Division en cours…' : outCount > 1 ? `Diviser en ${outCount} fichiers` : 'Extraire le fichier'}
          </button>
          {outCount > 1 && <p className="muted small center">Les fichiers seront téléchargés dans une archive ZIP.</p>}

          {outputs && outputs.length > 1 && (
            <div className="results">
              <h3>Fichiers créés</h3>
              <ul className="out-list">
                {outputs.map((o) => (
                  <li key={o.name}>
                    <button type="button" className="link" onClick={() => downloadBlob(o.bytes, o.name)}>{o.name}</button>
                    <span className="muted small"> ({o.pages} p.)</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
