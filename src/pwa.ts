// Installable-app glue: service worker registration, the Android/desktop
// install button, and a one-time "Add to Home Screen" hint for iOS Safari
// (which never shows an install prompt of its own).

const base = import.meta.env.BASE_URL;
const IOS_HINT_KEY = "gigly.iosInstallHintShown";

export function registerServiceWorker(): void {
  // Dev has no built worker; registering there would cache stale modules.
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  addEventListener("load", () => {
    navigator.serviceWorker.register(`${base}sw.js`, { scope: base }).catch((err) => console.warn("Service worker:", err));
  });
}

export function isStandalone(): boolean {
  return matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

// Shows `button` while the browser offers an install prompt (Chrome, Edge, Android).
export function wireInstallButton(button: HTMLButtonElement): void {
  let deferred: InstallPromptEvent | null = null;
  addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    button.hidden = false;
  });
  addEventListener("appinstalled", () => {
    deferred = null;
    button.hidden = true;
  });
  button.addEventListener("click", async () => {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice;
    deferred = null;
    button.hidden = true;
  });
}

function isIosSafari(): boolean {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
  return ios && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
}

function seen(): boolean {
  try {
    return localStorage.getItem(IOS_HINT_KEY) === "1";
  } catch {
    return true; // storage blocked: don't nag on every visit
  }
}

// Once per device: a small toast above the bottom bar explaining Share → Add to Home Screen.
export function maybeShowIosHint(host: HTMLElement): void {
  if (!isIosSafari() || isStandalone() || seen()) return;
  try {
    localStorage.setItem(IOS_HINT_KEY, "1");
  } catch {
    /* ignore */
  }
  const share = `<svg class="ios-share" viewBox="0 0 24 24" aria-label="Share" role="img"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M5 11v9h14v-9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const hint = document.createElement("div");
  hint.className = "toast toast--install";
  hint.setAttribute("role", "status");
  hint.innerHTML = `<img src="${base}icons/icon-192.png" alt="" width="40" height="40" />
    <p><strong>Get Gigly on your Home Screen.</strong> Tap ${share} then <strong>Add to Home Screen</strong>.</p>
    <button class="toast__close" aria-label="Dismiss">×</button>`;
  hint.querySelector("button")!.addEventListener("click", () => hint.remove());
  setTimeout(() => host.append(hint), 2500);
}
