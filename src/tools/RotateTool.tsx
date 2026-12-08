import { useState } from 'react';
import { degrees } from 'pdf-lib';
import { Dropzone } from '../components/Dropzone';
import { PageThumb } from '../components/PageThumb';
import { baseName, downloadBlob, type LoadedPdf } from '../lib/files';
import { loadPdf } from '../lib/load';
import { loadEditable } from '../lib/stamp';
import { useThumbs } from '../lib/useThumbs';
import { tr } from '../lib/i18n';

const norm = (r: number) => ((r % 360) + 360) % 360;

export function RotateTool() {
  const [file, setFile] = useState<LoadedPdf | null>(null);
  const [rot, setRot] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const thumbs = useThumbs();

  const load = async (list: File[]) => {
    setError(null);
    try {
      thumbs.reset();
      const f = await loadPdf(list[0], 0, thumbs.onThumb);
      setFile(f);
      setRot(Array(f.pageCount).fill(0));
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const turn = (i: number, by: number) => setRot((r) => r.map((v, k) => (k === i ? norm(v + by) : v)));
  const turnAll = (by: number) => setRot((r) => r.map((v) => norm(v + by)));

  const save = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      // Les pages sont tournées dans le fichier d'origine : liens, signets et formulaires sont gardés
      const doc = await loadEditable(file.bytes);
      doc.getPages().forEach((p, i) => {
        if (rot[i]) p.setRotation(degrees(norm(p.getRotation().angle + rot[i])));
      });
      await downloadBlob(await doc.save(), `${baseName(file.name)}-pivote.pdf`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!file) {
    return (
      <section className="tool">
        <h1>{tr('Pivoter PDF', 'Rotate PDF')}</h1>
        <p className="lead">{tr('Tournez toutes les pages ou seulement celles qui sont à l’envers.', 'Rotate all pages or only the ones that are upside down.')}</p>
        <Dropzone onFiles={load} />
        {error && <p className="error">{error}</p>}
        <p className="privacy">🔒 {tr("Tout se fait sur votre appareil : votre fichier n'est envoyé nulle part.", 'Everything happens on your device: your file is never sent anywhere.')}</p>
      </section>
    );
  }

  const changed = rot.filter(Boolean).length;
  return (
    <section className="tool tool-wide">
      <div className="workspace">
        <div className="main-col">
          <p className="hint">{tr('Cliquez sur une page pour la tourner d’un quart de tour vers la droite. Survolez-la pour la tourner vers la gauche.', 'Click a page to turn it a quarter turn to the right. Hover it to turn it to the left.')}</p>
          <div className="grid">
            {Array.from({ length: file.pageCount }, (_, i) => (
              <PageThumb
                key={i}
                src={thumbs.get(file.id, i)}
                rotation={rot[i]}
                selected={rot[i] !== 0}
                color="#2d7be5"
                onClick={() => turn(i, 90)}
                title={tr('Tourner vers la droite', 'Turn right')}
                label={<><strong>{i + 1}</strong>{rot[i] ? <span className="muted"> · {rot[i] === 90 ? '⟳ 90°' : rot[i] === 270 ? '⟲ 90°' : '180°'}</span> : null}</>}
                actions={
                  <>
                    <button type="button" title={tr('Tourner vers la gauche', 'Turn left')} onClick={(e) => { e.stopPropagation(); turn(i, -90); }}>⟲</button>
                    <button type="button" title={tr('Tourner vers la droite', 'Turn right')} onClick={(e) => { e.stopPropagation(); turn(i, 90); }}>⟳</button>
                  </>
                }
              />
            ))}
          </div>
        </div>
        <aside className="side-col">
          <h2>{tr('Pivoter', 'Rotate')}</h2>
          <div className="file-info">
            <div className="file-name" title={file.name}>{file.name}</div>
            <div className="muted small">{file.pageCount} page{file.pageCount > 1 ? 's' : ''}</div>
          </div>
          <div className="row">
            <button className="btn grow" type="button" onClick={() => turnAll(-90)}>⟲ {tr('Tout à gauche', 'All left')}</button>
            <button className="btn grow" type="button" onClick={() => turnAll(90)}>⟳ {tr('Tout à droite', 'All right')}</button>
          </div>
          <button className="btn" type="button" disabled={!changed} onClick={() => setRot(rot.map(() => 0))}>{tr('Annuler les rotations', 'Reset rotations')}</button>
          <p className="muted small">{changed} {tr(changed > 1 ? 'pages tournées' : 'page tournée', changed > 1 ? 'pages rotated' : 'page rotated')}</p>
          {error && <p className="error">{error}</p>}
          <button className="btn btn-primary btn-big btn-block" type="button" disabled={busy || !changed} onClick={save}>
            {busy ? tr('Enregistrement…', 'Saving…') : tr('Pivoter et télécharger', 'Rotate and download')}
          </button>
          <button className="btn btn-ghost" type="button" onClick={() => { setFile(null); thumbs.reset(); }}>{tr('Changer de fichier', 'Change file')}</button>
        </aside>
      </div>
    </section>
  );
}
