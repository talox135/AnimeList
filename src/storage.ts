// Drobné pomocníky pro localStorage (prohlížeč si pamatuje, kdo jsi, i po pádu).

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function safeSet(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* soukromý režim apod. */
  }
}
function safeDel(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* nic */
  }
}

const tokKey = (code: string, screen: boolean) => `as:${screen ? "tv" : "tok"}:${code}`;

export const store = {
  /** Anime vyřazená masterem (null = výchozí výběr). */
  pool: (): number[] | null => {
    try {
      const v = JSON.parse(safeGet("as:pool") ?? "null");
      return Array.isArray(v) ? v.map(Number).filter(Number.isInteger) : null;
    } catch {
      return null;
    }
  },
  setPool: (off: number[] | null) => (off ? safeSet("as:pool", JSON.stringify(off)) : safeDel("as:pool")),
  getToken: (code: string, screen = false) => safeGet(tokKey(code, screen)),
  setToken: (code: string, token: string, screen = false) => {
    safeSet(tokKey(code, screen), token);
    if (!screen) safeSet("as:last", code);
  },
  clearToken: (code: string, screen = false) => {
    safeDel(tokKey(code, screen));
    if (!screen && safeGet("as:last") === code) safeDel("as:last");
  },
  lastRoom: () => safeGet("as:last"),
  nick: () => safeGet("as:nick") ?? "",
  setNick: (n: string) => safeSet("as:nick", n),
  avatar: () => safeGet("as:avatar") ?? "",
  setAvatar: (a: string) => safeSet("as:avatar", a),
};

export function navigate(path: string) {
  if (location.pathname !== path) history.pushState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}
