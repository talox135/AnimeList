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

const MEMORY_MAX = 4000;

/** Číslo se zvedá, když se zásadně změní výchozí výběr v data/vyrazene.json, ať ho nepřebije starý uložený. */
const POOL = "as:pool2";

export const store = {
  /** Otisky otázek, témat a obrázků, které tenhle telefon už viděl (od nejstaršího). */
  memory: (): string[] => (safeGet("as:seen") ?? "").split(" ").filter(Boolean),
  remember: (k: string[]) => {
    const add = new Set(k);
    safeSet("as:seen", [...store.memory().filter((x) => !add.has(x)), ...add].slice(-MEMORY_MAX).join(" "));
  },
  forget: () => safeDel("as:seen"),
  /** Anime vyřazená masterem (null = výchozí výběr). */
  pool: (): number[] | null => {
    try {
      const v = JSON.parse(safeGet(POOL) ?? "null");
      return Array.isArray(v) ? v.map(Number).filter(Number.isInteger) : null;
    } catch {
      return null;
    }
  },
  setPool: (off: number[] | null) => (off ? safeSet(POOL, JSON.stringify(off)) : safeDel(POOL)),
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
