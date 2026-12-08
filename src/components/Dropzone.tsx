import { useRef, useState, type ReactNode } from 'react';
import { isPdf } from '../lib/files';
import { tr } from '../lib/i18n';

interface Props {
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  label?: ReactNode;
  compact?: boolean;
}

export function Dropzone({ multiple, onFiles, label, compact }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handle = (list: FileList | null) => {
    if (!list) return;
    const all = Array.from(list);
    const pdfs = all.filter(isPdf);
    setError(pdfs.length < all.length ? tr('Seuls les fichiers PDF sont acceptés.', 'Only PDF files are accepted.') : null);
    if (pdfs.length) onFiles(multiple ? pdfs : pdfs.slice(0, 1));
  };

  if (compact) {
    return (
      <>
        <button className="btn" type="button" onClick={() => input.current?.click()}>
          {label ?? tr('+ Ajouter des PDF', '+ Add PDFs')}
        </button>
        <input
          ref={input}
          type="file"
          accept="application/pdf,.pdf"
          multiple={multiple}
          hidden
          onChange={(e) => {
            handle(e.target.files);
            e.target.value = '';
          }}
        />
      </>
    );
  }

  return (
    <div
      className={`dropzone${over ? ' over' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        handle(e.dataTransfer.files);
      }}
    >
      <button className="btn btn-primary btn-big" type="button" onClick={() => input.current?.click()}>
        {multiple ? tr('Sélectionner des fichiers PDF', 'Select PDF files') : tr('Sélectionner un fichier PDF', 'Select a PDF file')}
      </button>
      <p className="muted">{label ?? tr('ou glissez-déposez vos fichiers ici', 'or drag and drop your files here')}</p>
      {error && <p className="error">{error}</p>}
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        multiple={multiple}
        hidden
        onChange={(e) => {
          handle(e.target.files);
          e.target.value = '';
        }}
      />
    </div>
  );
}
