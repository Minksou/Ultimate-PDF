import { useEffect, useRef, useState } from 'react';
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Dropzone } from '../components/Dropzone';
import { PageThumb } from '../components/PageThumb';
import { baseName, downloadBlob, uid } from '../lib/files';
import { tr } from '../lib/i18n';
import type { Orientation, PageSize } from '../lib/images';

interface Item {
  id: string;
  file: File;
  url: string;
}

function SortableImage({ item, position, onRemove }: { item: Item; position: number; onRemove: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
  return (
    <div ref={setNodeRef} className="sortable" style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }} {...attributes} {...listeners}>
      <PageThumb
        src={item.url}
        title={item.file.name}
        label={<><strong>{position}</strong><span className="muted"> · {item.file.name.length > 14 ? item.file.name.slice(0, 12) + '…' : item.file.name}</span></>}
        actions={<button type="button" title={tr("Retirer l'image", 'Remove image')} onClick={onRemove}>✕</button>}
      />
    </div>
  );
}

export function ImagesToPdfTool() {
  const [items, setItems] = useState<Item[]>([]);
  const [size, setSize] = useState<PageSize>('a4');
  const [orientation, setOrientation] = useState<Orientation>('auto');
  const [margin, setMargin] = useState(0);
  const [outName, setOutName] = useState('images');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const urls = useRef(new Set<string>());
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  // Libère les aperçus quand on quitte l'outil
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const add = (files: File[]) => {
    setError(null);
    const next = files.map((file) => {
      const url = URL.createObjectURL(file);
      urls.current.add(url);
      return { id: uid('img'), file, url };
    });
    if (items.length === 0 && files[0]) setOutName(files.length === 1 ? baseName(files[0].name) : 'images');
    setItems((it) => [...it, ...next]);
  };
  const remove = (id: string) =>
    setItems((it) => {
      const gone = it.find((x) => x.id === id);
      if (gone) { URL.revokeObjectURL(gone.url); urls.current.delete(gone.url); }
      return it.filter((x) => x.id !== id);
    });
  const onDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    setItems((it) => arrayMove(it, it.findIndex((x) => x.id === active.id), it.findIndex((x) => x.id === over.id)));
  };
  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const { imagesToPdf } = await import('../lib/images');
      const out = await imagesToPdf(items.map((i) => i.file), { size, orientation, margin }, (done, total) => setProgress({ done, total }));
      await downloadBlob(out, `${outName.trim() || 'images'}.pdf`);
    } catch (e) {
      setError(tr("Une image n'a pas pu être lue : ", 'An image could not be read: ') + ((e as Error)?.message || ''));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  if (items.length === 0) {
    return (
      <section className="tool">
        <h1>{tr('Images en PDF', 'Images to PDF')}</h1>
        <p className="lead">{tr('Réunissez vos photos et images (JPG, PNG…) dans un seul PDF, une image par page.', 'Combine your photos and images (JPG, PNG…) into a single PDF, one image per page.')}</p>
        <Dropzone kind="image" multiple onFiles={add} />
        <p className="privacy">🔒 {tr("Tout se fait sur votre appareil : vos images ne sont envoyées nulle part.", 'Everything happens on your device: your images are never sent anywhere.')}</p>
      </section>
    );
  }

  const tab = <T extends string>(value: T, current: T, set: (v: T) => void, label: string) => (
    <button type="button" className={value === current ? 'active' : ''} onClick={() => set(value)}>{label}</button>
  );

  return (
    <section className="tool tool-wide">
      <div className="workspace">
        <div className="main-col">
          <div className="toolbar">
            <Dropzone kind="image" multiple compact onFiles={add} />
            <button className="btn" type="button" onClick={() => setItems((it) => [...it].sort((a, b) => a.file.name.localeCompare(b.file.name, undefined, { numeric: true })))}>
              {tr('Trier par nom', 'Sort by name')}
            </button>
            <button className="btn btn-ghost" type="button" onClick={() => { items.forEach((i) => URL.revokeObjectURL(i.url)); urls.current.clear(); setItems([]); }}>
              {tr('Tout effacer', 'Clear all')}
            </button>
          </div>
          <p className="hint">{tr("Glissez-déposez les images pour choisir l'ordre des pages.", 'Drag and drop the images to choose the page order.')}</p>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={items.map((i) => i.id)} strategy={rectSortingStrategy}>
              <div className="grid">
                {items.map((it, i) => <SortableImage key={it.id} item={it} position={i + 1} onRemove={() => remove(it.id)} />)}
              </div>
            </SortableContext>
          </DndContext>
        </div>
        <aside className="side-col">
          <h2>{tr('Images en PDF', 'Images to PDF')}</h2>
          <div className="field">
            {tr('Taille des pages', 'Page size')}
            <div className="tabs">
              {tab<PageSize>('a4', size, setSize, 'A4')}
              {tab<PageSize>('letter', size, setSize, 'Letter')}
              {tab<PageSize>('fit', size, setSize, tr("Taille de l'image", 'Image size'))}
            </div>
          </div>
          {size !== 'fit' && (
            <div className="field">
              {tr('Orientation', 'Orientation')}
              <div className="tabs">
                {tab<Orientation>('auto', orientation, setOrientation, tr('Auto', 'Auto'))}
                {tab<Orientation>('portrait', orientation, setOrientation, tr('Portrait', 'Portrait'))}
                {tab<Orientation>('landscape', orientation, setOrientation, tr('Paysage', 'Landscape'))}
              </div>
            </div>
          )}
          <div className="field">
            {tr('Marges', 'Margins')}
            <div className="tabs">
              <button type="button" className={margin === 0 ? 'active' : ''} onClick={() => setMargin(0)}>{tr('Aucune', 'None')}</button>
              <button type="button" className={margin === 28 ? 'active' : ''} onClick={() => setMargin(28)}>{tr('Petites', 'Small')}</button>
              <button type="button" className={margin === 57 ? 'active' : ''} onClick={() => setMargin(57)}>{tr('Grandes', 'Large')}</button>
            </div>
          </div>
          <label className="field">
            <span>{tr('Nom du fichier final', 'Output file name')}</span>
            <div className="input-suffix">
              <input value={outName} onChange={(e) => setOutName(e.target.value)} />
              <span>.pdf</span>
            </div>
          </label>
          <p className="muted small">{items.length} {tr(items.length > 1 ? 'pages' : 'page', items.length > 1 ? 'pages' : 'page')}</p>
          {busy && progress && (
            <div className="progress">
              <div className="bar" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
              <span>Image {progress.done} / {progress.total}</span>
            </div>
          )}
          {error && <p className="error">{error}</p>}
          <button className="btn btn-primary btn-big btn-block" type="button" disabled={busy} onClick={create}>
            {busy ? tr('Création en cours…', 'Creating…') : tr('Créer le PDF', 'Create PDF')}
          </button>
        </aside>
      </div>
    </section>
  );
}
