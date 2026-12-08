import { useState } from 'react';
import { ToolShell } from '../components/ToolShell';
import { baseName, isImage } from '../lib/files';
import { tr } from '../lib/i18n';
import type { WatermarkOptions } from '../lib/watermark';

export function WatermarkTool() {
  const [text, setText] = useState(tr('CONFIDENTIEL', 'CONFIDENTIAL'));
  const [layout, setLayout] = useState<WatermarkOptions['layout']>('diagonal');
  const [color, setColor] = useState('#e5322d');
  const [opacity, setOpacity] = useState(25);
  const [scale, setScale] = useState(70);
  return (
    <ToolShell
      kind="both"
      title={tr('Ajouter un filigrane', 'Add a watermark')}
      lead={tr('Écrivez un texte comme « CONFIDENTIEL » ou « COPIE » en travers d’un PDF ou d’une photo (JPG, PNG).', 'Write a text like "CONFIDENTIAL" or "COPY" across a PDF or a photo (JPG, PNG).')}
      actionLabel={tr('Ajouter le filigrane', 'Add watermark')}
      busyLabel={tr('En cours…', 'Working…')}
      options={() => (
        <>
          <label className="field">
            {tr('Texte du filigrane', 'Watermark text')}
            <input type="text" value={text} maxLength={60} onChange={(e) => setText(e.target.value)} />
          </label>
          <div className="field">
            {tr('Disposition', 'Layout')}
            <div className="tabs">
              <button type="button" className={layout === 'diagonal' ? 'active' : ''} onClick={() => setLayout('diagonal')}>{tr('En diagonale', 'Diagonal')}</button>
              <button type="button" className={layout === 'horizontal' ? 'active' : ''} onClick={() => setLayout('horizontal')}>{tr('Horizontal', 'Horizontal')}</button>
              <button type="button" className={layout === 'mosaic' ? 'active' : ''} onClick={() => setLayout('mosaic')}>{tr('Répété', 'Repeated')}</button>
            </div>
          </div>
          <div className="row">
            <label className="field">
              {tr('Couleur', 'Color')}
              <input type="color" className="color-input" value={color} onChange={(e) => setColor(e.target.value)} />
            </label>
            <label className="field grow">
              {tr('Transparence', 'Opacity')} ({opacity} %)
              <input type="range" min={5} max={100} value={opacity} onChange={(e) => setOpacity(parseInt(e.target.value, 10))} />
            </label>
            <label className="field grow">
              {tr('Taille', 'Size')} ({scale} %)
              <input type="range" min={20} max={100} value={scale} onChange={(e) => setScale(parseInt(e.target.value, 10))} />
            </label>
          </div>
        </>
      )}
      run={async (file) => {
        if (!text.trim()) throw new Error(tr('Écrivez le texte du filigrane.', 'Enter the watermark text.'));
        const [{ addWatermark, watermarkImage }, { hexToRgb }] = await Promise.all([import('../lib/watermark'), import('../lib/stamp')]);
        const opts = { text, layout, color: hexToRgb(color), opacity: opacity / 100, scale: scale / 100, bold: true };
        if (isImage(file)) {
          const blob = await watermarkImage(file, opts);
          const ext = blob.type === 'image/png' ? 'png' : 'jpg';
          return { blob, name: `${baseName(file.name)}-filigrane.${ext}`, summary: tr('Filigrane ajouté à la photo.', 'Watermark added to the photo.') };
        }
        const bytes = new Uint8Array(await file.arrayBuffer());
        const out = await addWatermark(bytes, opts);
        return { blob: new Blob([out as BlobPart], { type: 'application/pdf' }), name: `${baseName(file.name)}-filigrane.pdf`, summary: tr('Filigrane ajouté.', 'Watermark added.') };
      }}
      note={<p>{tr("Le filigrane est posé par-dessus le contenu, en transparence, pour qu'on puisse toujours lire la page. Les lettres sans équivalent dans la police standard (emoji, alphabets non latins) sont remplacées par « ? ».", 'The watermark is laid over the content, semi-transparent, so the page stays readable. Characters the standard font cannot show (emoji, non-Latin scripts) are replaced by "?".')}</p>}
    />
  );
}
