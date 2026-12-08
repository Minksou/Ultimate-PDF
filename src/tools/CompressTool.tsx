import { useState } from 'react';
import { ToolShell } from '../components/ToolShell';
import { baseName, formatSize } from '../lib/files';
import { tr } from '../lib/i18n';
import type { Level } from '../lib/compress';

type Choice = Level | 'images';

export function CompressTool() {
  const [level, setLevel] = useState<Choice>('recommended');
  const levels: { id: Choice; title: string; text: string }[] = [
    { id: 'light', title: tr('Légère', 'Light'), text: tr('Qualité presque intacte, gain modéré.', 'Almost untouched quality, moderate saving.') },
    { id: 'recommended', title: tr('Recommandée', 'Recommended'), text: tr('Bon équilibre entre qualité et poids. Idéal pour un e-mail.', 'Good balance between quality and size. Ideal for e-mail.') },
    { id: 'strong', title: tr('Forte', 'Strong'), text: tr('Fichier plus léger, images moins nettes.', 'Smaller file, less sharp images.') },
    { id: 'images', title: tr('Maximale', 'Maximum'), text: tr("Chaque page devient une image : le plus léger, mais le texte n'est plus sélectionnable.", 'Each page becomes an image: the smallest, but text can no longer be selected.') },
  ];
  return (
    <ToolShell
      title={tr('Compresser PDF', 'Compress PDF')}
      lead={tr('Réduisez le poids de votre PDF en gardant une bonne qualité.', 'Reduce the size of your PDF while keeping good quality.')}
      actionLabel={tr('Compresser', 'Compress')}
      busyLabel={tr('Compression en cours…', 'Compressing…')}
      unit={level === 'images' ? 'Page' : 'Image'}
      options={() => (
        <div className="choice" role="radiogroup" aria-label={tr('Niveau de compression', 'Compression level')}>
          {levels.map((l) => (
            <label key={l.id} className={level === l.id ? 'active' : ''}>
              <input type="radio" name="level" checked={level === l.id} onChange={() => setLevel(l.id)} />
              <span>
                <strong>{l.title}</strong>
                <small>{l.text}</small>
              </span>
            </label>
          ))}
        </div>
      )}
      run={async (file, onProgress) => {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const lib = await import('../lib/compress');
        const out = level === 'images' ? await lib.compressAsImages(bytes, onProgress) : await lib.compressPdf(bytes, level, onProgress);
        const saved = 1 - out.length / bytes.length;
        const summary =
          saved > 0.01
            ? tr(
                `${formatSize(bytes.length)} → ${formatSize(out.length)} (−${Math.round(saved * 100)} %)`,
                `${formatSize(bytes.length)} → ${formatSize(out.length)} (−${Math.round(saved * 100)}%)`,
              )
            : tr('Ce PDF est déjà bien optimisé : le fichier ne peut pas être allégé davantage à ce niveau.', 'This PDF is already well optimised: it cannot be made smaller at this level.');
        return { blob: new Blob([out as BlobPart], { type: 'application/pdf' }), name: `${baseName(file.name)}-compresse.pdf`, summary };
      }}
      note={
        <p>
          {tr(
            "La compression réduit surtout les photos et images du PDF. Un PDF qui ne contient que du texte est souvent déjà léger et change peu. Le niveau « Maximale » transforme chaque page en image : à utiliser seulement si le poids compte plus que tout.",
            'Compression mostly shrinks the photos and images in the PDF. A text-only PDF is usually already small and changes little. The "Maximum" level turns every page into an image: use it only when size matters most.',
          )}
        </p>
      }
    />
  );
}
