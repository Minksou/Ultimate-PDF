import { useState } from 'react';
import { ToolShell } from '../components/ToolShell';
import { baseName } from '../lib/files';
import { tr } from '../lib/i18n';
import type { HPos, VPos } from '../lib/numbering';

export function NumbersTool() {
  const [vertical, setVertical] = useState<VPos>('bottom');
  const [horizontal, setHorizontal] = useState<HPos>('center');
  const [format, setFormat] = useState(0);
  const [start, setStart] = useState(1);
  const [fromPage, setFromPage] = useState(1);
  const [size, setSize] = useState(11);
  const formats = [
    { label: '1', tpl: '{n}' },
    { label: tr('Page 1', 'Page 1'), tpl: 'Page {n}' },
    { label: '1 / 10', tpl: '{n} / {total}' },
    { label: tr('Page 1 sur 10', 'Page 1 of 10'), tpl: tr('Page {n} sur {total}', 'Page {n} of {total}') },
  ];
  const spots: [VPos, HPos][] = [
    ['top', 'left'], ['top', 'center'], ['top', 'right'],
    ['bottom', 'left'], ['bottom', 'center'], ['bottom', 'right'],
  ];
  return (
    <ToolShell
      title={tr('Numéroter les pages', 'Add page numbers')}
      lead={tr('Ajoutez des numéros de page à votre PDF, à l’endroit de votre choix.', 'Add page numbers to your PDF, wherever you want.')}
      actionLabel={tr('Ajouter les numéros', 'Add numbers')}
      busyLabel={tr('En cours…', 'Working…')}
      options={() => (
        <>
          <div className="field">
            {tr('Position', 'Position')}
            <div className="spot-picker" role="radiogroup" aria-label={tr('Position', 'Position')}>
              {spots.map(([v, h]) => (
                <button
                  key={v + h}
                  type="button"
                  role="radio"
                  aria-checked={vertical === v && horizontal === h}
                  className={`${v} ${h}${vertical === v && horizontal === h ? ' active' : ''}`}
                  onClick={() => { setVertical(v); setHorizontal(h); }}
                  title={`${v === 'top' ? tr('En haut', 'Top') : tr('En bas', 'Bottom')} · ${h === 'left' ? tr('à gauche', 'left') : h === 'right' ? tr('à droite', 'right') : tr('au centre', 'center')}`}
                >
                  <span />
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            {tr('Texte', 'Text')}
            <div className="tabs">
              {formats.map((f, i) => (
                <button key={f.tpl} type="button" className={format === i ? 'active' : ''} onClick={() => setFormat(i)}>{f.label}</button>
              ))}
            </div>
          </div>
          <div className="row">
            <label className="field grow">
              {tr('Premier numéro', 'First number')}
              <input type="number" min={0} value={start} onChange={(e) => setStart(Math.max(0, parseInt(e.target.value, 10) || 0))} />
            </label>
            <label className="field grow">
              {tr('Commencer à la page', 'Start on page')}
              <input type="number" min={1} value={fromPage} onChange={(e) => setFromPage(Math.max(1, parseInt(e.target.value, 10) || 1))} />
            </label>
            <label className="field grow">
              {tr('Taille du texte', 'Text size')}
              <input type="number" min={6} max={48} value={size} onChange={(e) => setSize(Math.min(48, Math.max(6, parseInt(e.target.value, 10) || 11)))} />
            </label>
          </div>
        </>
      )}
      run={async (file) => {
        const { addPageNumbers } = await import('../lib/numbering');
        const bytes = new Uint8Array(await file.arrayBuffer());
        const out = await addPageNumbers(bytes, {
          vertical, horizontal, template: formats[format].tpl, start, fromPage, size, margin: 28, color: [0.15, 0.15, 0.15],
        });
        return { blob: new Blob([out as BlobPart], { type: 'application/pdf' }), name: `${baseName(file.name)}-numerote.pdf`, summary: tr('Numéros ajoutés.', 'Numbers added.') };
      }}
      note={<p>{tr('« Commencer à la page » permet par exemple de ne pas numéroter une page de garde. Les numéros sont placés à 1 cm du bord.', '"Start on page" lets you skip a cover page, for example. Numbers are placed 1 cm from the edge.')}</p>}
    />
  );
}
