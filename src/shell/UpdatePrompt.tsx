import { useEffect } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";
import styles from "./UpdatePrompt.module.css";

export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW();

  useEffect(() => {
    if (!offlineReady || needRefresh) return;
    const id = window.setTimeout(() => setOfflineReady(false), 4000);
    return () => window.clearTimeout(id);
  }, [needRefresh, offlineReady, setOfflineReady]);

  if (needRefresh) {
    return (
      <div className={styles.banner} role="status">
        <p>A new version is ready.</p>
        <div className={styles.actions}>
          <button type="button" className={styles.primary} onClick={() => void updateServiceWorker(true)}>
            Update
          </button>
          <button type="button" className={styles.quiet} onClick={() => setNeedRefresh(false)}>
            Later
          </button>
        </div>
      </div>
    );
  }

  if (!offlineReady) return null;

  return (
    <div className={styles.banner} role="status">
      <p>Ready for offline play.</p>
      <div className={styles.actions}>
        <button type="button" className={styles.quiet} onClick={() => setOfflineReady(false)}>
          OK
        </button>
      </div>
    </div>
  );
}
