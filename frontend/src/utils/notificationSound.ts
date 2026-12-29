// Générateur de sons de notification via Web Audio API (aucun fichier audio externe requis)
type SoundKind = "message" | "notification" | "call";

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedCtx) {
    sharedCtx = new AudioCtx();
  }
  if (sharedCtx.state === "suspended") {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

export function playNotificationSound(kind: SoundKind = "notification"): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const playTone = (freq: number, start: number, duration: number, volume = 0.14) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = kind === "call" ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    };

    if (kind === "message") {
      playTone(660, now, 0.12, 0.15);
      playTone(880, now + 0.11, 0.16, 0.15);
    } else if (kind === "call") {
      playTone(523.25, now, 0.22, 0.18);
      playTone(659.25, now + 0.24, 0.22, 0.18);
      playTone(783.99, now + 0.48, 0.28, 0.18);
    } else {
      playTone(587.33, now, 0.14, 0.14);
      playTone(783.99, now + 0.13, 0.2, 0.14);
    }
  } catch {
    // Ignore autoplay restrictions before first user gesture
  }
}

let swRegistered = false;

export function ensureNotificationServiceWorker(): void {
  if (typeof window === "undefined" || !("serviceWorker" in navigator) || swRegistered) return;
  swRegistered = true;
  navigator.serviceWorker.register("/sw.js").catch(() => {
    swRegistered = false;
  });
}

export function showSystemNotification(title: string, body: string, targetUrl = "/"): void {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;

  ensureNotificationServiceWorker();

  const options: NotificationOptions & { vibrate?: number[] } = {
    body,
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    tag: `linhostyle-${Date.now()}`,
    vibrate: [200, 100, 200],
    data: { url: targetUrl },
  };

  // Sur Android Chrome, ServiceWorkerRegistration.showNotification est obligatoire
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker
      .getRegistration("/sw.js")
      .then((reg) => {
        if (reg) {
          return reg.showNotification(title, options);
        }
        return navigator.serviceWorker.ready.then((readyReg) =>
          readyReg.showNotification(title, options)
        );
      })
      .catch(() => {
        try {
          const notif = new Notification(title, options);
          notif.onclick = () => {
            window.focus();
            if (targetUrl && window.location.pathname !== targetUrl) {
              window.location.href = targetUrl;
            }
            notif.close();
          };
        } catch {
          // ignore
        }
      });
    return;
  }

  try {
    const notif = new Notification(title, options);
    notif.onclick = () => {
      window.focus();
      if (targetUrl && window.location.pathname !== targetUrl) {
        window.location.href = targetUrl;
      }
      notif.close();
    };
  } catch {
    // ignore
  }
}
