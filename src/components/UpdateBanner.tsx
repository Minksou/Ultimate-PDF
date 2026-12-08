import { useEffect, useState } from 'react';
import { isDesktopApp } from '../lib/files';
import type { Update } from '@tauri-apps/plugin-updater';

/**
 * Application de bureau uniquement : au démarrage, regarde si une nouvelle
 * version est publiée sur GitHub et propose de l'installer.
 */
export function UpdateBanner() {
  const [update, setUpdate] = useState<Update | null>(null);
  const [state, setState] = useState<'idle' | 'downloading' | 'error'>('idle');
  const [progress, setProgress] = useState(0);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (!isDesktopApp()) return;
    import('@tauri-apps/plugin-updater')
      .then(({ check }) => check())
      .then((u) => u && setUpdate(u))
      .catch(() => {
        /* hors ligne ou GitHub injoignable : on réessaiera au prochain lancement */
      });
  }, []);

  if (!update || hidden) return null;

  const install = async () => {
    setState('downloading');
    let total = 0;
    let done = 0;
    try {
      await update.downloadAndInstall((e) => {
        if (e.event === 'Started') total = e.data.contentLength ?? 0;
        if (e.event === 'Progress') {
          done += e.data.chunkLength;
          if (total) setProgress(Math.round((done / total) * 100));
        }
      });
      const { relaunch } = await import('@tauri-apps/plugin-process');
      await relaunch();
    } catch {
      setState('error');
    }
  };

  return (
    <div className="update-banner" role="status">
      {state === 'error' ? (
        <span>La mise à jour a échoué. Réessayez plus tard ou téléchargez la dernière version sur GitHub.</span>
      ) : state === 'downloading' ? (
        <span>Téléchargement de la version {update.version}… {progress ? `${progress} %` : ''}</span>
      ) : (
        <>
          <span>
            Une nouvelle version d'Ultimate PDF est disponible (<strong>{update.version}</strong>).
          </span>
          <button className="btn btn-primary" type="button" onClick={install}>
            Mettre à jour et redémarrer
          </button>
          <button className="btn btn-ghost" type="button" onClick={() => setHidden(true)}>
            Plus tard
          </button>
        </>
      )}
    </div>
  );
}
