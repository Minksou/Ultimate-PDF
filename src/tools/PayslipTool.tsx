import { useEffect, useMemo, useRef, useState } from 'react';
import { Dropzone } from '../components/Dropzone';
import { LockIcon, PayslipIcon } from '../components/Icons';
import { baseName, downloadZip, formatSize } from '../lib/files';
import { tr } from '../lib/i18n';
import { renderPage, type PdfDoc } from '../lib/pdfjs';
import { buildPayslips, findPassword, groupByEmployee, nameKey, openSource, pageText, readAt, safeFileName, type Employee, type TextBox } from '../lib/payslips';

type PwMode = 'none' | 'same' | 'file';

const PREVIEW_W = 640;

function defaultPeriod() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function PayslipTool() {
  const [file, setFile] = useState<File | null>(null);
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [doc, setDoc] = useState<PdfDoc | null>(null);
  const [preview, setPreview] = useState<{ url: string; boxes: TextBox[]; width: number; height: number } | null>(null);
  const [anchor, setAnchor] = useState<TextBox | null>(null);
  const [employees, setEmployees] = useState<Employee[] | null>(null);
  const [prefix, setPrefix] = useState(`${tr('Paie', 'Payslip')}_${defaultPeriod()}`);
  const [mode, setMode] = useState<PwMode>('none');
  const [samePw, setSamePw] = useState('');
  const [table, setTable] = useState<Map<string, string> | null>(null);
  const [tableInfo, setTableInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const sheetInput = useRef<HTMLInputElement>(null);

  // Libère le document quand on quitte l'outil
  useEffect(() => () => void doc?.loadingTask.destroy(), [doc]);

  const load = async (list: File[]) => {
    const f = list[0];
    setError(null);
    setEmployees(null);
    setAnchor(null);
    setDone(null);
    try {
      const b = new Uint8Array(await f.arrayBuffer());
      let d: PdfDoc;
      try {
        d = await openSource(b);
      } catch (e) {
        throw new Error(
          (e as Error)?.name === 'PasswordException'
            ? tr('Ce PDF est protégé par un mot de passe.', 'This PDF is password-protected.')
            : tr("Ce fichier n'est pas un PDF valide.", 'This file is not a valid PDF.'),
        );
      }
      const [img, text] = await Promise.all([renderPage(d, 1, PREVIEW_W * 2, 'image/jpeg'), pageText(d, 1)]);
      if (!text.boxes.length) throw new Error(tr("Ce PDF ne contient pas de texte lisible (bulletins scannés ?) : impossible de trouver les noms.", 'This PDF has no readable text (scanned payslips?): names cannot be found.'));
      setFile(f);
      setBytes(b);
      setDoc(d);
      setPreview({ url: img.url, ...text });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const pick = async (box: TextBox) => {
    if (!doc || !preview) return;
    setAnchor(box);
    setBusy(tr('Lecture des noms…', 'Reading names…'));
    setError(null);
    setDone(null);
    try {
      const groups = await groupByEmployee(doc, box, (d, t) => setProgress({ done: d, total: t }));
      setEmployees(groups);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  const importSheet = async (f: File) => {
    setError(null);
    try {
      const { readSheet, passwordTable } = await import('../lib/sheet');
      const entries = passwordTable(await readSheet(f));
      if (!entries.length) throw new Error(tr('Aucune ligne « nom + mot de passe » trouvée dans ce fichier.', 'No "name + password" rows found in this file.'));
      setTable(new Map(entries.map((e) => [nameKey(e.name), e.password])));
      // Le nouveau fichier remplace les mots de passe saisis à la main
      setEmployees((list) => list?.map((e) => ({ ...e, password: '' })) ?? null);
      setTableInfo(tr(`${f.name} : ${entries.length} salarié(s)`, `${f.name}: ${entries.length} employee(s)`));
    } catch (e) {
      setError(tr('Fichier illisible : ', 'Unreadable file: ') + (e as Error).message);
    }
  };

  // Mot de passe effectif de chaque salarié selon le mode choisi
  const rows = useMemo(() => {
    if (!employees) return [];
    const used = new Map<string, number>();
    return employees.map((e) => {
      let fileName = `${safeFileName(prefix.trim() || 'Paie')}_${safeFileName(e.name)}`;
      const n = (used.get(fileName) ?? 0) + 1;
      used.set(fileName, n);
      if (n > 1) fileName += `_${n}`;
      const password = mode === 'none' ? '' : mode === 'same' ? samePw : e.password || (table ? findPassword(e.name, table) : '');
      return { ...e, fileName: `${fileName}.pdf`, password };
    });
  }, [employees, prefix, mode, samePw, table]);

  useEffect(() => setDone(null), [rows]);

  const missing = mode !== 'none' ? rows.filter((r) => !r.password).length : 0;

  const create = async () => {
    if (!bytes || !rows.length) return;
    setBusy(tr('Création des bulletins…', 'Creating payslips…'));
    setError(null);
    setDone(null);
    try {
      const files = await buildPayslips(bytes, rows, (d, t) => setProgress({ done: d, total: t }));
      await downloadZip(files, `${safeFileName(prefix.trim() || 'Paie')}.zip`);
      setDone(
        tr(
          `${files.length} bulletins créés${mode !== 'none' ? ', protégés par mot de passe' : ''}.`,
          `${files.length} payslips created${mode !== 'none' ? ', password-protected' : ''}.`,
        ),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  const rename = (id: string, name: string) => setEmployees((list) => list?.map((e) => (e.id === id ? { ...e, name } : e)) ?? null);
  const setPw = (id: string, password: string) => setEmployees((list) => list?.map((e) => (e.id === id ? { ...e, password } : e)) ?? null);

  if (!file || !preview) {
    return (
      <section className="tool">
        <span className="tool-badge"><PayslipIcon size={18} /> {tr('Espace RH', 'HR space')}</span>
        <h1>{tr('Bulletins de paie par salarié', 'Payslips per employee')}</h1>
        <p className="lead">
          {tr(
            'Déposez le PDF de paie du mois : il est découpé en un fichier par salarié, nommé à son nom, et protégé par mot de passe si vous le souhaitez.',
            "Drop the month's payroll PDF: it is split into one file per employee, named after them, and password-protected if you wish.",
          )}
        </p>
        <Dropzone onFiles={load} />
        {error && <p className="error">{error}</p>}
        <p className="privacy">🔒 {tr('Les bulletins restent sur votre ordinateur : rien n’est envoyé sur internet.', 'Payslips stay on your computer: nothing is sent over the internet.')}</p>
      </section>
    );
  }

  const scale = PREVIEW_W / preview.width;
  const selectedName = anchor ? readAt(preview.boxes, anchor) : '';

  return (
    <section className="tool tool-wide">
      <div className="workspace">
        <div className="main-col">
          <div className={`step${anchor ? ' done' : ''}`}>
            <span className="step-num">1</span>
            <div>
              <strong>{tr('Cliquez sur le nom du salarié dans le bulletin ci-dessous', 'Click the employee name on the payslip below')}</strong>
              <p className="muted small">
                {anchor
                  ? tr(`Zone choisie : « ${selectedName} ». Le nom sera lu au même endroit sur chaque page. Cliquez ailleurs pour changer.`, `Selected: "${selectedName}". The name will be read at the same place on every page. Click elsewhere to change.`)
                  : tr('Survolez le bulletin : les textes cliquables s’encadrent.', 'Hover over the payslip: clickable texts get a frame.')}
              </p>
            </div>
          </div>
          <div className="slip-preview" style={{ width: PREVIEW_W, height: preview.height * scale }}>
            <img src={preview.url} alt="" draggable={false} />
            {preview.boxes.map((b, i) => (
              <button
                key={i}
                type="button"
                className={`slip-box${anchor === b ? ' picked' : ''}`}
                style={{ left: b.x * scale - 2, top: b.y * scale - 2, width: b.w * scale + 4, height: b.h * scale * 1.25 + 4 }}
                title={b.str}
                onClick={() => pick(b)}
              />
            ))}
          </div>

          {employees && (
            <>
              <div className="step done">
                <span className="step-num">2</span>
                <div>
                  <strong>{tr(`Vérifiez les ${employees.length} salariés trouvés`, `Check the ${employees.length} employees found`)}</strong>
                  <p className="muted small">{tr('Vous pouvez corriger un nom en cliquant dessus.', 'You can fix a name by clicking it.')}</p>
                </div>
              </div>
              <table className="emp-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>{tr('Salarié', 'Employee')}</th>
                    <th>{tr('Pages', 'Pages')}</th>
                    <th>{tr('Fichier', 'File')}</th>
                    {mode === 'file' && <th>{tr('Mot de passe', 'Password')}</th>}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={r.id} className={mode !== 'none' && !r.password ? 'warn' : ''}>
                      <td>{i + 1}</td>
                      <td><input className="cell-input" value={r.name} onChange={(e) => rename(r.id, e.target.value)} /></td>
                      <td>{r.pages.length > 1 ? `${r.pages[0]}-${r.pages[r.pages.length - 1]}` : r.pages[0]}</td>
                      <td className="muted small file-cell">{r.fileName}</td>
                      {mode === 'file' && (
                        <td>
                          <input
                            className="cell-input"
                            type="text"
                            value={r.password}
                            placeholder={tr('introuvable : à saisir', 'not found: type it')}
                            onChange={(e) => setPw(r.id, e.target.value)}
                          />
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </div>

        <aside className="side-col">
          <h2>{tr('Bulletins de paie', 'Payslips')}</h2>
          <div className="file-info">
            <div className="file-name" title={file.name}>{file.name}</div>
            <div className="muted small">{formatSize(file.size)} · {doc?.numPages} page{(doc?.numPages ?? 0) > 1 ? 's' : ''}</div>
          </div>
          <label className="field">
            {tr('Début du nom des fichiers', 'File name prefix')}
            <input value={prefix} onChange={(e) => setPrefix(e.target.value)} />
            <span className="muted small">{tr('Ex. : ', 'E.g.: ')}{safeFileName(prefix.trim() || 'Paie')}_Dupont_Marie.pdf</span>
          </label>

          <div className="field">
            <span className="field-title"><LockIcon size={16} /> {tr('Mot de passe', 'Password')}</span>
            <div className="choice compact">
              {([
                ['none', tr('Aucun', 'None')],
                ['same', tr('Le même pour tous', 'Same for everyone')],
                ['file', tr('Un par salarié (fichier Excel ou CSV)', 'One per employee (Excel or CSV file)')],
              ] as [PwMode, string][]).map(([m, label]) => (
                <label key={m} className={mode === m ? 'active' : ''}>
                  <input type="radio" name="pw" checked={mode === m} onChange={() => setMode(m)} />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>
          {mode === 'same' && (
            <label className="field">
              {tr('Mot de passe commun', 'Shared password')}
              <input type="text" value={samePw} onChange={(e) => setSamePw(e.target.value)} autoComplete="off" />
            </label>
          )}
          {mode === 'file' && (
            <div className="field">
              <button className="btn" type="button" onClick={() => sheetInput.current?.click()}>
                {table ? tr('Changer de fichier', 'Change file') : tr('Importer le fichier des mots de passe', 'Import the password file')}
              </button>
              <input ref={sheetInput} type="file" hidden accept=".xlsx,.csv,.txt" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importSheet(f); e.target.value = ''; }} />
              {tableInfo && <span className="muted small">✓ {tableInfo}</span>}
              <span className="muted small">
                {tr(
                  'Une ligne par salarié : une colonne « Nom » (ou « Nom » et « Prénom ») et une colonne « Mot de passe ».',
                  'One row per employee: a "Name" column (or "Last name" and "First name") and a "Password" column.',
                )}
              </span>
            </div>
          )}

          {busy && (
            <div className="progress">
              <div className="bar" style={{ width: progress?.total ? `${(progress.done / progress.total) * 100}%` : '5%' }} />
              <span>{busy} {progress?.total ? `${progress.done} / ${progress.total}` : ''}</span>
            </div>
          )}
          {error && <p className="error">{error}</p>}
          {missing > 0 && <p className="error">{tr(`${missing} salarié(s) sans mot de passe : complétez le tableau.`, `${missing} employee(s) without a password: fill in the table.`)}</p>}
          {done && <p className="ok">✅ {done}</p>}
          <button className="btn btn-primary btn-big btn-block" type="button" disabled={!!busy || !employees?.length || missing > 0} onClick={create}>
            {employees?.length
              ? tr(`Créer les ${employees.length} bulletins`, `Create ${employees.length} payslips`)
              : tr('Choisissez d’abord le nom', 'Pick the name first')}
          </button>
          <button className="btn btn-ghost" type="button" onClick={() => { setFile(null); setPreview(null); setEmployees(null); setAnchor(null); }}>
            {tr('Changer de fichier', 'Change file')}
          </button>
          <p className="muted small">{tr('Fichier source : ', 'Source file: ')}{baseName(file.name)}</p>
        </aside>
      </div>
    </section>
  );
}
