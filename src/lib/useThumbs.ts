import { useCallback, useState } from 'react';

/** Stocke les miniatures générées, indexées par « fichier:page ». */
export function useThumbs() {
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const onThumb = useCallback((fileId: string, pageIndex: number, url: string) => {
    setThumbs((t) => ({ ...t, [`${fileId}:${pageIndex}`]: url }));
  }, []);
  const get = useCallback((fileId: string, pageIndex: number) => thumbs[`${fileId}:${pageIndex}`] ?? null, [thumbs]);
  const reset = useCallback(() => setThumbs({}), []);
  return { onThumb, get, reset };
}
