import { useMemo, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Dropzone } from '../components/Dropzone';
import { PageThumb } from '../components/PageThumb';
import { baseName, downloadBlob, uid, type LoadedPdf } from '../lib/files';
import { loadPdf } from '../lib/load';
import { buildPdf } from '../lib/pages';
import { useThumbs } from '../lib/useThumbs';
import { tr } from '../lib/i18n';

interface MergePage {
  id: string;
  fileId: string;
  pageIndex: number;
  rotation: number;
}

const letter = (i: number) => String.fromCharCode(65 + (i % 26));

function SortablePage(props: {
  page: MergePage;
  position: number;
  file: LoadedPdf;
  fileIndex: number;
  src: string | null;
  onRotate: () => void;
  onRemove: () => void;
  onDuplicate: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: props.page.id });
  return (
    <div
      ref={setNodeRef}
      className="sortable"
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.3 : 1 }}
      {...attributes}
      {...listeners}
    >
      <PageThumb
        src={props.src}
        color={props.file.color}
        rotation={props.page.rotation}
        title={`${props.file.name}, page ${props.page.pageIndex + 1}`}
        badges={<span className="badge" style={{ background: props.file.color }}>{letter(props.fileIndex)}</span>}
        label={
          <>
            <strong>{props.position}</strong>
            <span className="muted"> · {letter(props.fileIndex)} p.{props.page.pageIndex + 1}</span>
          </>
        }
        actions={
          <>
            <button type="button" title={tr('Pivoter de 90°', 'Rotate 90°')} onClick={props.onRotate}>⟳</button>
            <button type="button" title={tr('Dupliquer la page', 'Duplicate page')} onClick={props.onDuplicate}>⧉</button>
            <button type="button" title={tr('Retirer la page', 'Remove page')} onClick={props.onRemove}>✕</button>
          </>
        }
      />
    </div>
  );
}

export function MergeTool() {
  const [files, setFiles] = useState<LoadedPdf[]>([]);
  const [pages, setPages] = useState<MergePage[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outName, setOutName] = useState(tr('fusion', 'merged'));
  const [activeId, setActiveId] = useState<string | null>(null);
  const thumbs = useThumbs();

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const fileById = useMemo(() => new Map(files.map((f, i) => [f.id, { file: f, index: i }])), [files]);

  const pagesOf = (f: LoadedPdf): MergePage[] =>
    Array.from({ length: f.pageCount }, (_, i) => ({ id: uid('pg'), fileId: f.id, pageIndex: i, rotation: 0 }));

  const addFiles = async (list: File[]) => {
    setError(null);
    const added: LoadedPdf[] = [];
    for (const [k, file] of list.entries()) {
      try {
        added.push(await loadPdf(file, files.length + k, thumbs.onThumb));
      } catch (e) {
        setError((e as Error).message);
      }
    }
    if (!added.length) return;
    if (files.length === 0 && added.length) setOutName(baseName(added[0].name) + tr('-fusion', '-merged'));
    setFiles((f) => [...f, ...added]);
    setPages((p) => [...p, ...added.flatMap(pagesOf)]);
  };

  const removeFile = (id: string) => {
    setFiles((f) => f.filter((x) => x.id !== id));
    setPages((p) => p.filter((x) => x.fileId !== id));
  };

  const readdFile = (f: LoadedPdf) => setPages((p) => [...p, ...pagesOf(f)]);

  const sortByFile = () =>
    setPages((p) =>
      [...p].sort(
        (a, b) => fileById.get(a.fileId)!.index - fileById.get(b.fileId)!.index || a.pageIndex - b.pageIndex,
      ),
    );

  /** Alterne les pages : A1, B1, A2, B2… (pratique pour les scans recto / verso). */
  const interleave = () =>
    setPages((p) => {
      const queues = files.map((f) => p.filter((x) => x.fileId === f.id));
      const out: MergePage[] = [];
      const max = Math.max(0, ...queues.map((q) => q.length));
      for (let i = 0; i < max; i++) for (const q of queues) if (q[i]) out.push(q[i]);
      return out;
    });

  const onDragStart = (e: DragStartEvent) => setActiveId(String(e.active.id));
  const onDragEnd = (e: DragEndEvent) => {
    setActiveId(null);
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    setPages((p) => {
      const from = p.findIndex((x) => x.id === active.id);
      const to = p.findIndex((x) => x.id === over.id);
      return arrayMove(p, from, to);
    });
  };

  const update = (id: string, fn: (p: MergePage) => MergePage | null) =>
    setPages((list) => list.flatMap((p) => (p.id === id ? (fn(p) ? [fn(p)!] : []) : [p])));

  const duplicate = (id: string) =>
    setPages((list) => {
      const i = list.findIndex((p) => p.id === id);
      const copy = { ...list[i], id: uid('pg') };
      return [...list.slice(0, i + 1), copy, ...list.slice(i + 1)];
    });

  const merge = async () => {
    setBusy(true);
    setError(null);
    try {
      const sources = new Map(files.map((f) => [f.id, f.bytes]));
      const out = await buildPdf(pages, sources);
      downloadBlob(out, `${outName.trim() || tr('fusion', 'merged')}.pdf`);
    } catch (e) {
      setError(tr('La fusion a échoué : ', 'Merge failed: ') + ((e as Error).message || tr('erreur inconnue', 'unknown error')));
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setFiles([]);
    setPages([]);
    thumbs.reset();
    setError(null);
  };

  if (!files.length) {
    return (
      <section className="tool">
        <h1>{tr('Fusionner des PDF', 'Merge PDF files')}</h1>
        <p className="lead">
          {tr(
            'Combinez plusieurs PDF en un seul et choisissez exactement où va chaque page, en la faisant glisser.',
            'Combine several PDFs into one and drag each page exactly where you want it.',
          )}
        </p>
        <Dropzone multiple onFiles={addFiles} />
        {error && <p className="error">{error}</p>}
        <p className="privacy">🔒 {tr('Vos fichiers ne quittent jamais votre ordinateur : tout est traité sur votre appareil.', 'Your files never leave your computer: everything is processed on your device.')}</p>
      </section>
    );
  }

  const activePage = activeId ? pages.find((p) => p.id === activeId) : null;
  const activeFile = activePage ? fileById.get(activePage.fileId) : null;

  return (
    <section className="tool tool-wide">
      <div className="workspace">
        <div className="main-col">
          <div className="toolbar">
            <Dropzone multiple compact onFiles={addFiles} />
            <button className="btn" type="button" onClick={sortByFile} title={tr("Remet les pages dans l'ordre des fichiers", 'Put pages back in file order')}>
              {tr('Trier par fichier', 'Sort by file')}
            </button>
            {files.length > 1 && (
              <button className="btn" type="button" onClick={interleave} title="A1, B1, A2, B2…">
                {tr('Alterner les fichiers', 'Interleave files')}
              </button>
            )}
            <button className="btn" type="button" onClick={() => setPages((p) => [...p].reverse())}>
              {tr("Inverser l'ordre", 'Reverse order')}
            </button>
            <button className="btn btn-ghost" type="button" onClick={reset}>
              {tr('Tout effacer', 'Clear all')}
            </button>
          </div>
          <p className="hint">
            {tr(
              'Glissez-déposez les pages pour choisir leur position dans le PDF final. Survolez une page pour la pivoter, la dupliquer ou la retirer.',
              'Drag and drop pages to choose their position in the final PDF. Hover a page to rotate, duplicate or remove it.',
            )}
          </p>
          {pages.length === 0 ? (
            <p className="empty">{tr("Aucune page. Ajoutez des PDF ou remettez les pages d'un fichier depuis la liste.", 'No pages. Add PDFs or put back the pages of a file from the list.')}</p>
          ) : (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActiveId(null)}>
              <SortableContext items={pages.map((p) => p.id)} strategy={rectSortingStrategy}>
                <div className="grid">
                  {pages.map((p, i) => {
                    const f = fileById.get(p.fileId)!;
                    return (
                      <SortablePage
                        key={p.id}
                        page={p}
                        position={i + 1}
                        file={f.file}
                        fileIndex={f.index}
                        src={thumbs.get(p.fileId, p.pageIndex)}
                        onRotate={() => update(p.id, (x) => ({ ...x, rotation: (x.rotation + 90) % 360 }))}
                        onRemove={() => update(p.id, () => null)}
                        onDuplicate={() => duplicate(p.id)}
                      />
                    );
                  })}
                </div>
              </SortableContext>
              <DragOverlay>
                {activePage && activeFile ? (
                  <PageThumb
                    src={thumbs.get(activePage.fileId, activePage.pageIndex)}
                    color={activeFile.file.color}
                    rotation={activePage.rotation}
                    label={`${letter(activeFile.index)} p.${activePage.pageIndex + 1}`}
                    style={{ cursor: 'grabbing', boxShadow: '0 12px 30px rgba(0,0,0,.25)' }}
                  />
                ) : null}
              </DragOverlay>
            </DndContext>
          )}
        </div>

        <aside className="side-col">
          <h2>{tr('Fusionner', 'Merge')}</h2>
          <ul className="file-list">
            {files.map((f, i) => {
              const used = pages.filter((p) => p.fileId === f.id).length;
              return (
                <li key={f.id}>
                  <span className="badge" style={{ background: f.color }}>{letter(i)}</span>
                  <div className="file-info">
                    <div className="file-name" title={f.name}>{f.name}</div>
                    <div className="muted small">
                      {used} / {f.pageCount} {tr(`page${f.pageCount > 1 ? 's' : ''} utilisée${used > 1 ? 's' : ''}`, `page${f.pageCount > 1 ? 's' : ''} used`)}
                    </div>
                  </div>
                  <button className="icon-btn" type="button" title={tr('Ajouter à nouveau toutes ses pages à la fin', 'Add all its pages again at the end')} onClick={() => readdFile(f)}>＋</button>
                  <button className="icon-btn" type="button" title={tr('Retirer ce fichier', 'Remove this file')} onClick={() => removeFile(f.id)}>✕</button>
                </li>
              );
            })}
          </ul>
          <label className="field">
            <span>{tr('Nom du fichier final', 'Output file name')}</span>
            <div className="input-suffix">
              <input value={outName} onChange={(e) => setOutName(e.target.value)} />
              <span>.pdf</span>
            </div>
          </label>
          <p className="muted small">{pages.length} page{pages.length > 1 ? 's' : ''} {tr('au total', 'in total')}</p>
          {error && <p className="error">{error}</p>}
          <button className="btn btn-primary btn-big btn-block" type="button" disabled={busy || pages.length === 0} onClick={merge}>
            {busy ? tr('Fusion en cours…', 'Merging…') : tr('Fusionner et télécharger', 'Merge and download')}
          </button>
        </aside>
      </div>
    </section>
  );
}
