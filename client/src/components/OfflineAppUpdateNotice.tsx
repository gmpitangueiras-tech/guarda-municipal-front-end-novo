import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Download, X } from "lucide-react";
import "./OfflineAppShell.css";

export default function OfflineAppUpdateNotice() {
  const [updateReady, setUpdateReady] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!import.meta.env.PROD || !window.isSecureContext || !("serviceWorker" in navigator)) return;

    let disposed = false;
    let registration: ServiceWorkerRegistration | null = null;

    const inspectWaitingWorker = () => {
      if (!disposed && registration?.waiting && navigator.serviceWorker.controller) {
        setDismissed(false);
        setUpdateReady(true);
      }
    };

    const onUpdateFound = () => {
      const installing = registration?.installing;
      if (!installing) return;
      const onStateChange = () => {
        if (installing.state === "installed") inspectWaitingWorker();
      };
      installing.addEventListener("statechange", onStateChange);
    };

    const requestUpdateCheck = () => {
      if (navigator.onLine && registration) void registration.update().catch(() => undefined);
    };

    navigator.serviceWorker.addEventListener("controllerchange", inspectWaitingWorker);
    window.addEventListener("online", requestUpdateCheck);

    const baseUrl = new URL(import.meta.env.BASE_URL, window.location.origin);
    const workerUrl = new URL("sw.js", baseUrl);
    void navigator.serviceWorker.register(workerUrl.href, {
      scope: baseUrl.pathname,
      updateViaCache: "none",
    }).then((currentRegistration) => {
      if (disposed) return;
      registration = currentRegistration;
      registration.addEventListener("updatefound", onUpdateFound);
      inspectWaitingWorker();
      requestUpdateCheck();
    }).catch(() => {
      // Offline shell is an enhancement; failure must not affect login or online access.
    });

    return () => {
      disposed = true;
      window.removeEventListener("online", requestUpdateCheck);
      navigator.serviceWorker.removeEventListener("controllerchange", inspectWaitingWorker);
      registration?.removeEventListener("updatefound", onUpdateFound);
    };
  }, []);

  if (!updateReady || dismissed) return null;

  return createPortal(
    <aside className="offline-app-update" role="status" aria-live="polite" aria-atomic="true">
      <div className="offline-app-update__icon" aria-hidden="true"><Download size={18} /></div>
      <div className="offline-app-update__copy">
        <strong>Nova versão pronta</strong>
        <p>Quando terminar o trabalho nesta aba, feche todas as abas do app e abra novamente. A atualização do shell não lê nem modifica o cofre IndexedDB.</p>
      </div>
      <button className="offline-app-update__dismiss" type="button" onClick={() => setDismissed(true)} aria-label="Dispensar aviso de atualização">
        <X size={18} aria-hidden="true" />
      </button>
    </aside>,
    document.body,
  );
}
