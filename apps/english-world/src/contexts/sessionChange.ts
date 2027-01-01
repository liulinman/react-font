// Browser windows share the session cookie. The event carries no identity:
// only a fresh response from the server can confirm who owns the session.
const key = "freewing:session-change";

export function notifySessionChange() {
  try {
    const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
      n.toString(16).padStart(2, "0"),
    ).join("");
    localStorage.setItem(key, nonce);
  } catch {
    // Private windows may disable storage. A channel requires no storage.
    try {
      const channel = new BroadcastChannel(key);
      channel.postMessage("check");
      channel.close();
    } catch {
      // Recheck when the other window next receives focus.
    }
  }
}

export function observeSessionChange(check: (changed: boolean) => void) {
  const signal = () => check(true);
  const storage = (event: StorageEvent) => {
    if (event.key === key) signal();
  };
  const focus = () => {
    if (!document.hidden) check(false);
  };
  const restore = (event: PageTransitionEvent) => {
    if (event.persisted) focus();
  };
  let channel: BroadcastChannel | undefined;
  try {
    channel = new BroadcastChannel(key);
    channel.onmessage = signal;
  } catch {
    // The storage listener and focus fallback remain available.
  }
  window.addEventListener("storage", storage);
  window.addEventListener("focus", focus);
  window.addEventListener("pageshow", restore);
  document.addEventListener("visibilitychange", focus);
  return () => {
    window.removeEventListener("storage", storage);
    window.removeEventListener("focus", focus);
    window.removeEventListener("pageshow", restore);
    document.removeEventListener("visibilitychange", focus);
    channel?.close();
  };
}
