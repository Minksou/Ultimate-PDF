import { useEffect, useState } from 'react';
import { openSaved, revealSaved, type SavedFile } from '../lib/files';
import { tr } from '../lib/i18n';

const KINDS: Record<string, { label: string; color: string }> = {
  pdf: { label: 'PDF', color: '#e5322d' },
  docx: { label: 'W', color: '#2d7be5' },
  zip: { label: 'ZIP', color: '#6b7a8f' },
};

/**
 * Application de bureau : après un enregistrement, petite fenêtre en bas à
 * droite (comme celle d'un navigateur) pour ouvrir le fichier tout de suite
 * ou le montrer dans l'explorateur.
 */
export function SavedToast() {
  const [file, setFile] = useState<SavedFile | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const on = (e: Event) => {
      setFile((e as CustomEvent<SavedFile>).detail);
      setError(null);
    };
    window.addEventListener('file-saved', on);
    return () => window.removeEventListener('file-saved', on);
  }, []);

  if (!file) return null;
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const kind = KINDS[ext] ?? { label: ext.toUpperCase().slice(0, 4), color: '#6b7a8f' };

  const run = (fn: (p: string) => Promise<void>) => async () => {
    try {
      await fn(file.path);
    } catch {
      setError(tr("Impossible d'ouvrir ce fichier. A-t-il été déplacé ?", 'Could not open this file. Was it moved?'));
    }
  };

  return (
    <div className="saved-toast" role="status">
      <button type="button" className="saved-main" onClick={run(openSaved)} title={tr('Ouvrir le fichier', 'Open the file')}>
        <span className="saved-icon" style={{ background: kind.color }}>{kind.label}</span>
        <span className="saved-text">
          <strong>{tr('Fichier enregistré', 'File saved')}</strong>
          <span className="saved-name" title={file.path}>{file.name}</span>
        </span>
      </button>
      <button type="button" className="icon-btn saved-close" title={tr('Fermer', 'Close')} onClick={() => setFile(null)}>
        ✕
      </button>
      {error && <p className="error">{error}</p>}
      <div className="saved-actions">
        <button type="button" className="btn btn-primary" onClick={run(openSaved)}>
          {tr('Ouvrir', 'Open')}
        </button>
        <button type="button" className="btn" onClick={run(revealSaved)}>
          {tr('Afficher dans le dossier', 'Show in folder')}
        </button>
      </div>
    </div>
  );
}
