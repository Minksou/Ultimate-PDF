import { useRef, useState, type ReactNode } from 'react';
import { isPdf } from '../lib/files';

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
    setError(pdfs.length < all.length ? 'Seuls les fichiers PDF sont acceptés.' : null);
    if (pdfs.length) onFiles(multiple ? pdfs : pdfs.slice(0, 1));
  };

  if (compact) {
    return (
      <>
        <button className="btn" type="button" onClick={() => input.current?.click()}>
          {label ?? '+ Ajouter des PDF'}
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
        {multiple ? 'Sélectionner des fichiers PDF' : 'Sélectionner un fichier PDF'}
      </button>
      <p className="muted">{label ?? 'ou glissez-déposez vos fichiers ici'}</p>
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
