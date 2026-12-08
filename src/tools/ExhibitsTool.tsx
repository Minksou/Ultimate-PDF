import { useState } from 'react';
import { Dropzone } from '../components/Dropzone';
import { StackIcon } from '../components/Icons';
import { baseName, downloadBlob, downloadZip, isImage, uid } from '../lib/files';
import { tr } from '../lib/i18n';
import { safeName } from '../lib/stamp';

interface Item {
  id: string;
  title: string;
  fileName: string;
  bytes: Uint8Array;
  pages: number;
}

const COLORS: { id: string; label: () => string; rgb: [number, number, number] }[] = [
  { id: 'red', label: () => tr('Rouge', 'Red'), rgb: [0.78, 0.1, 0.1] },
  { id: 'blue', label: () => tr('Bleu', 'Blue'), rgb: [0.1, 0.2, 0.65] },
  { id: 'black', label: () => tr('Noir', 'Black'), rgb: [0, 0, 0] },
];

const today = () => new Date().toLocaleDateString(tr('fr-FR', 'en-GB'));

export function ExhibitsTool() {
  const [items, setItems] = useState<Item[]>([]);
  const [caseName, setCaseName] = useState('');
  const [court, setCourt] = useState('');
  const [party, setParty] = useState('');
  const [date, setDate] = useState(today());
  const [everyPage, setEveryPage] = useState(true);
  const [color, setColor] = useState('red');
  const [output, setOutput] = useState<'single' | 'zip'>('single');
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const add = async (files: File[]) => {
    setError(null);
    setDone(null);
    setBusy(tr('Lecture des pièces…', 'Reading exhibits…'));
    const added: Item[] = [];
    const bad: string[] = [];
    try {
      const [{ loadEditable }, { imagesToPdf }] = await Promise.all([import('../lib/stamp'), import('../lib/images')]);
      for (const f of files) {
        try {
          const bytes = isImage(f) ? await imagesToPdf([f], { size: 'a4', orientation: 'auto', margin: 28 }) : new Uint8Array(await f.arrayBuffer());
          const doc = await loadEditable(bytes);
          added.push({ id: uid('piece'), title: baseName(f.name).replace(/[_]+/g, ' ').trim(), fileName: f.name, bytes, pages: doc.getPageCount() });
        } catch (e) {
          bad.push(`${f.name} (${(e as Error).message})`);
        }
      }
      setItems((it) => [...it, ...added]);
      if (bad.length) setError(tr('Non ajouté : ', 'Not added: ') + bad.join(', '));
    } finally {
      setBusy(null);
    }
  };

  const move = (i: number, d: number) =>
    setItems((it) => {
      const j = i + d;
      if (j < 0 || j >= it.length) return it;
      const next = [...it];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const build = async () => {
    setBusy(tr('Création du dossier…', 'Building the file…'));
    setError(null);
    setDone(null);
    try {
      const { buildExhibits } = await import('../lib/exhibits');
      const label = tr('Pièce n°', 'Exhibit');
      const res = await buildExhibits(
        items.map((i) => ({ title: i.title.trim() || i.fileName, bytes: i.bytes })),
        {
          heading: tr('BORDEREAU DE COMMUNICATION DE PIÈCES', 'LIST OF EXHIBITS'),
          info: [
            [tr('Affaire', 'Case'), caseName],
            [tr('Juridiction', 'Court'), court],
            [tr('Pour', 'For'), party],
            [tr('Date', 'Date'), date],
          ],
          label,
          colTitle: tr('Désignation de la pièce', 'Description'),
          colPages: tr('Pages', 'Pages'),
          everyPage,
          color: COLORS.find((c) => c.id === color)!.rgb,
        },
        (d, t) => setProgress({ done: d, total: t }),
      );
      const stem = safeName(caseName.trim() ? `${tr('Dossier', 'File')} ${caseName}` : tr('Dossier de pièces', 'Exhibits'));
      if (output === 'single') {
        await downloadBlob(res.single, `${stem}.pdf`);
      } else {
        const pad = String(res.pieces.length).length < 2 ? 2 : String(res.pieces.length).length;
        await downloadZip(
          [
            { name: `00 - ${tr('Bordereau', 'List of exhibits')}.pdf`, bytes: res.list },
            ...res.pieces.map((p, k) => ({ name: `${String(k + 1).padStart(pad, '0')} - ${safeName(p.title).slice(0, 60).trim()}.pdf`, bytes: p.bytes })),
          ],
          `${stem}.zip`,
        );
      }
      setDone(tr(`Dossier créé : bordereau + ${items.length} pièce(s).`, `File created: list + ${items.length} exhibit(s).`));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  if (!items.length) {
    return (
      <section className="tool">
        <span className="tool-badge"><StackIcon size={18} /> {tr('Espace RH', 'HR space')}</span>
        <h1>{tr('Bordereau de pièces', 'List of exhibits')}</h1>
        <p className="lead">
          {tr(
            'Pour un contentieux ou un contrôle : déposez vos pièces, chacune reçoit un tampon « Pièce n° 1, 2, 3… » et le bordereau est créé automatiquement en première page.',
            'For a dispute or an audit: drop your documents, each gets an "Exhibit 1, 2, 3…" stamp and the list of exhibits is created automatically as the first page.',
          )}
        </p>
        <Dropzone kind="both" multiple onFiles={add} />
        {busy && <p className="muted">{busy}</p>}
        {error && <p className="error">{error}</p>}
        <p className="privacy">🔒 {tr('Tout se fait sur votre ordinateur : vos pièces ne sont envoyées nulle part.', 'Everything happens on your computer: your documents are never sent anywhere.')}</p>
      </section>
    );
  }

  return (
    <section className="tool tool-wide">
      <div className="workspace">
        <div className="main-col">
          <div className="toolbar">
            <Dropzone kind="both" multiple compact onFiles={add} />
            <button className="btn btn-ghost" type="button" onClick={() => setItems([])}>{tr('Tout effacer', 'Clear all')}</button>
          </div>
          <p className="hint">{tr('Les pièces sont numérotées dans cet ordre. Modifiez la désignation telle qu’elle doit apparaître dans le bordereau.', 'Exhibits are numbered in this order. Edit each description as it should appear in the list.')}</p>
          <table className="emp-table pieces">
            <thead>
              <tr>
                <th>N°</th>
                <th>{tr('Désignation de la pièce', 'Description')}</th>
                <th>{tr('Pages', 'Pages')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((it, i) => (
                <tr key={it.id}>
                  <td><span className="piece-num">{i + 1}</span></td>
                  <td>
                    <input className="cell-input" value={it.title} onChange={(e) => setItems((l) => l.map((x) => (x.id === it.id ? { ...x, title: e.target.value } : x)))} />
                    <div className="muted small piece-file">{it.fileName}</div>
                  </td>
                  <td>{it.pages}</td>
                  <td className="piece-actions">
                    <button className="icon-btn" type="button" title={tr('Monter', 'Move up')} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                    <button className="icon-btn" type="button" title={tr('Descendre', 'Move down')} disabled={i === items.length - 1} onClick={() => move(i, 1)}>↓</button>
                    <button className="icon-btn" type="button" title={tr('Retirer', 'Remove')} onClick={() => setItems((l) => l.filter((x) => x.id !== it.id))}>✕</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <aside className="side-col">
          <h2>{tr('Bordereau', 'List of exhibits')}</h2>
          <label className="field">{tr('Affaire', 'Case')}<input value={caseName} placeholder={tr('Ex. : M. Dupont c/ Société X', 'E.g.: Smith v. Company X')} onChange={(e) => setCaseName(e.target.value)} /></label>
          <label className="field">{tr('Juridiction', 'Court')}<input value={court} placeholder={tr('Ex. : Conseil de prud’hommes de Lyon', 'E.g.: Employment tribunal')} onChange={(e) => setCourt(e.target.value)} /></label>
          <label className="field">{tr('Pour', 'For')}<input value={party} placeholder={tr('Ex. : Société X, défenderesse', 'E.g.: Company X, respondent')} onChange={(e) => setParty(e.target.value)} /></label>
          <label className="field">{tr('Date', 'Date')}<input value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <div className="field">
            {tr('Couleur du tampon', 'Stamp colour')}
            <div className="tabs">
              {COLORS.map((c) => <button key={c.id} type="button" className={color === c.id ? 'active' : ''} onClick={() => setColor(c.id)}>{c.label()}</button>)}
            </div>
          </div>
          <label className="check"><input type="checkbox" checked={everyPage} onChange={(e) => setEveryPage(e.target.checked)} /> <span>{tr('Tamponner chaque page (sinon la 1re page de chaque pièce)', 'Stamp every page (otherwise the first page of each exhibit)')}</span></label>
          <div className="field">
            {tr('Fichier à créer', 'Output')}
            <div className="tabs">
              <button type="button" className={output === 'single' ? 'active' : ''} onClick={() => setOutput('single')}>{tr('Un seul PDF', 'One PDF')}</button>
              <button type="button" className={output === 'zip' ? 'active' : ''} onClick={() => setOutput('zip')}>{tr('Un fichier par pièce', 'One file per exhibit')}</button>
            </div>
          </div>
          {busy && (
            <div className="progress">
              <div className="bar" style={{ width: progress?.total ? `${(progress.done / progress.total) * 100}%` : '5%' }} />
              <span>{busy} {progress?.total ? `${progress.done} / ${progress.total}` : ''}</span>
            </div>
          )}
          {error && <p className="error">{error}</p>}
          {done && <p className="ok">✅ {done}</p>}
          <button className="btn btn-primary btn-big btn-block" type="button" disabled={!!busy} onClick={build}>
            {tr(`Créer le dossier (${items.length} pièce${items.length > 1 ? 's' : ''})`, `Create the file (${items.length} exhibit${items.length > 1 ? 's' : ''})`)}
          </button>
        </aside>
      </div>
    </section>
  );
}
