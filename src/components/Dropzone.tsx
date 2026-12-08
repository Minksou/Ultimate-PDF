import { useRef, useState, type ReactNode } from 'react';
import { isImage, isPdf } from '../lib/files';
import { tr } from '../lib/i18n';

interface Props {
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  label?: ReactNode;
  compact?: boolean;
  /** Type de fichiers acceptés (PDF par défaut). */
  kind?: 'pdf' | 'image' | 'both';
}

export function Dropzone({ multiple, onFiles, label, compact, kind = 'pdf' }: Props) {
  const images = kind === 'image';
  const imageTypes = 'image/jpeg,image/png,image/webp,image/gif,image/bmp,.jpg,.jpeg,.png,.webp,.gif,.bmp';
  const accept = kind === 'image' ? imageTypes : kind === 'both' ? `application/pdf,.pdf,${imageTypes}` : 'application/pdf,.pdf';
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handle = (list: FileList | null) => {
    if (!list) return;
    const all = Array.from(list);
    const pdfs = all.filter(kind === 'image' ? isImage : kind === 'both' ? (f) => isPdf(f) || isImage(f) : isPdf);
    const wrong = kind === 'image'
      ? tr('Seules les images (JPG, PNG, WebP, GIF, BMP) sont acceptées.', 'Only images (JPG, PNG, WebP, GIF, BMP) are accepted.')
      : kind === 'both'
        ? tr('Seuls les PDF et les images sont acceptés.', 'Only PDFs and images are accepted.')
        : tr('Seuls les fichiers PDF sont acceptés.', 'Only PDF files are accepted.');
    setError(pdfs.length < all.length ? wrong : null);
    if (pdfs.length) onFiles(multiple ? pdfs : pdfs.slice(0, 1));
  };

  if (compact) {
    return (
      <>
        <button className="btn" type="button" onClick={() => input.current?.click()}>
          {label ?? (images ? tr('+ Ajouter des images', '+ Add images') : kind === 'both' ? tr('+ Ajouter des pièces', '+ Add exhibits') : tr('+ Ajouter des PDF', '+ Add PDFs'))}
        </button>
        <input
          ref={input}
          type="file"
          accept={accept}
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
        {images
          ? tr('Sélectionner des images', 'Select images')
          : kind === 'both'
            ? tr('Sélectionner les pièces (PDF ou images)', 'Select exhibits (PDFs or images)')
          : multiple
            ? tr('Sélectionner des fichiers PDF', 'Select PDF files')
            : tr('Sélectionner un fichier PDF', 'Select a PDF file')}
      </button>
      <p className="muted">{label ?? tr('ou glissez-déposez vos fichiers ici', 'or drag and drop your files here')}</p>
      {error && <p className="error">{error}</p>}
      <input
        ref={input}
        type="file"
        accept={accept}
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
