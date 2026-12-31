// Postaví data/anime.json z anime listů v data/lists/*.txt.
//
// 1. Každý řádek listu spáruje s anime na AniListu (vyhledávání + ruční opravy v data/overrides.json).
// 2. Stáhne detaily (žánry, studio, hodnocení, postavy s obrázky...).
// 3. Z AnimeThemes stáhne openingy/endingy (odkazy na audio a video).
// 4. Zapíše data/anime.json a přehled data/REPORT.md (co se spárovalo s čím, co je k ověření).
//
// Spárování se cachuje v data/cache/, takže nový člověk = jen jeho nové tituly.
// Spuštění: node scripts/build-dataset.mjs   (--offline = jen zkontroluje listy, bez internetu)
// Běží v GitHub Actions (.github/workflows/dataset.yml) po každé změně v data/lists.

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LISTS_DIR = path.join(ROOT, "data/lists");
const OVERRIDES = path.join(ROOT, "data/overrides.json");
const CACHE_DIR = path.join(ROOT, "data/cache");
const MATCH_CACHE = path.join(CACHE_DIR, "matches.json");
const THEME_CACHE = path.join(CACHE_DIR, "themes.json");
const OUT = path.join(ROOT, "data/anime.json");
const REPORT = path.join(ROOT, "data/REPORT.md");

const OFFLINE = process.argv.includes("--offline");
const FORCE_THEMES = process.argv.includes("--refresh-themes");
const ANILIST = "https://graphql.anilist.co";
const ANILIST_DELAY = 2200; // AniList někdy pouští jen 30 dotazů/min
const THEMES_DELAY = 600;
const LOW_SCORE = 0.62; // pod tímhle skóre podobnosti dáme do reportu ⚠️

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);

// ---------- Pomocné funkce na texty ----------

export function normalize(s) {
  return String(s ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[’'`´]/g, "")
    .replace(/√/g, " root ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function parseList(text) {
  const out = [];
  const seen = new Set();
  for (let line of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    line = line.trim();
    if (!line || line.startsWith("#")) continue;
    // "12. Název", "24: Název", "90- Název" -> "Název" (ale "86" nebo "100 Meters" zůstanou)
    line = line.replace(/^\d+\s*[.:)\-–]\s*/, "").trim();
    line = line.replace(/\.$/, "").trim();
    if (!line) continue;
    const key = normalize(line);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(line);
  }
  return out;
}

function bigrams(s) {
  const t = ` ${s} `;
  const m = new Map();
  for (let i = 0; i < t.length - 1; i++) {
    const g = t.slice(i, i + 2);
    m.set(g, (m.get(g) ?? 0) + 1);
  }
  return m;
}

/** Podobnost dvou názvů 0–1 (Dice koeficient na dvojicích písmen + bonus za přesnou shodu). */
export function similarity(a, b) {
  a = normalize(a);
  b = normalize(b);
  if (!a || !b) return 0;
  if (a === b) return 1;
  const A = bigrams(a);
  const B = bigrams(b);
  let inter = 0;
  for (const [g, n] of A) inter += Math.min(n, B.get(g) ?? 0);
  const total = [...A.values()].reduce((x, y) => x + y, 0) + [...B.values()].reduce((x, y) => x + y, 0);
  let score = (2 * inter) / total;
  if (a.length > 4 && (b.startsWith(a) || a.startsWith(b))) score = Math.max(score, 0.85);
  return score;
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch {
    return fallback;
  }
}

async function writeJson(file, data, pretty = true) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(data, null, pretty ? 2 : 0) + "\n");
}

// ---------- AniList ----------

async function anilist(query, variables) {
  for (let attempt = 0; attempt < 8; attempt++) {
    let res;
    try {
      res = await fetch(ANILIST, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ query, variables }),
      });
    } catch (e) {
      log(`  síťová chyba (${e.message}), zkouším znovu…`);
      await sleep(5000);
      continue;
    }
    if (res.status === 429 || res.status >= 500) {
      const wait = Number(res.headers.get("retry-after") ?? 30) * 1000 + 1000;
      log(`  AniList ${res.status}, čekám ${Math.round(wait / 1000)} s…`);
      await sleep(wait);
      continue;
    }
    const json = await res.json();
    await sleep(ANILIST_DELAY);
    if (json.errors?.length) throw new Error(`AniList: ${JSON.stringify(json.errors).slice(0, 400)}`);
    return json.data;
  }
  throw new Error("AniList: příliš mnoho neúspěšných pokusů");
}

const SEARCH_Q = `
query ($q: String) {
  Page(perPage: 8) {
    media(search: $q, type: ANIME, sort: SEARCH_MATCH) {
      id format popularity seasonYear
      title { romaji english native }
      synonyms
    }
  }
}`;

const DETAIL_Q = `
query ($ids: [Int]) {
  Page(perPage: 10) {
    media(id_in: $ids, type: ANIME) {
      id idMal format status episodes duration season seasonYear
      startDate { year }
      title { romaji english native }
      synonyms genres
      tags { name rank isMediaSpoiler isGeneralSpoiler }
      studios(isMain: true) { nodes { name } }
      averageScore popularity favourites source countryOfOrigin
      coverImage { extraLarge large color }
      bannerImage
      characters(sort: [ROLE, RELEVANCE, ID], perPage: 14) {
        edges {
          role
          node { id name { full native alternative } image { large } gender favourites }
        }
      }
    }
  }
}`;

// Pokračování: kvůli openingům z dalších řad (v listech bývá jen ta první).
const RELATIONS_Q = `
query ($ids: [Int]) {
  Page(perPage: 25) {
    media(id_in: $ids, type: ANIME) {
      id
      title { romaji english }
      relations { edges { relationType node { id type format status popularity title { romaji english } coverImage { large } bannerImage } } }
    }
  }
}`;
// Odkud brát další obrázky (plakáty a scény filmů, speciálů a dalších řad).
const PICS = new Set(["SEQUEL", "PREQUEL", "SIDE_STORY", "ALTERNATIVE", "PARENT", "SUMMARY"]);
const SERIES = new Set(["TV", "TV_SHORT", "ONA"]);
const realImage = (u) => (u && !/\/default\.(jpg|png)$/i.test(u) ? u : null);
const firstWord = (t) => normalize(t ?? "").split(" ")[0];

/** Mapa anime z listu -> jeho další řady [{ id, title }] a do `pics` obrázky ze stejné série. Řady, které mají v listech vlastní řádek, vynechá. */
async function fetchSeasons(ids, pics) {
  const mine = new Set(ids);
  const owner = new Map(ids.map((id) => [id, id]));
  const names = new Map(); // anime z listu -> první slova názvů, ať k Narutovi nespadne Boruto
  const out = new Map(ids.map((id) => [id, []]));
  let frontier = ids;
  for (let depth = 0; depth < 12 && frontier.length; depth++) {
    const next = [];
    for (let i = 0; i < frontier.length; i += 25) {
      const data = await anilist(RELATIONS_Q, { ids: frontier.slice(i, i + 25) });
      for (const m of data?.Page?.media ?? []) {
        const root = owner.get(m.id);
        if (root === m.id) names.set(root, new Set([firstWord(m.title.romaji), firstWord(m.title.english)].filter(Boolean)));
        for (const { relationType, node: x } of m.relations?.edges ?? []) {
          if (PICS.has(relationType) && x.type === "ANIME" && !mine.has(x.id) && (x.popularity ?? 0) > 5000) {
            const same = [x.title.romaji, x.title.english].some((t) => t && names.get(root)?.has(firstWord(t)));
            const list = pics.get(root) ?? pics.set(root, new Map()).get(root);
            if (same && !list.has(x.id)) list.set(x.id, { cover: realImage(x.coverImage?.large), banner: x.bannerImage ?? null });
          }
          if (relationType !== "SEQUEL" || x.type !== "ANIME" || mine.has(x.id) || owner.has(x.id) || x.status === "NOT_YET_RELEASED") continue;
          const same = [x.title.romaji, x.title.english].some((t) => t && names.get(root)?.has(firstWord(t)));
          if (!same) continue;
          owner.set(x.id, root);
          next.push(x.id); // i přes film se jde dál, za ním bývá další řada
          if (SERIES.has(x.format)) out.get(root).push({ id: x.id, title: x.title.english ?? x.title.romaji });
        }
      }
    }
    log(`  další řady, krok ${depth + 1}: ${next.length}`);
    frontier = next;
  }
  return out;
}

const FORMAT_BONUS = { TV: 0.04, MOVIE: 0.03, ONA: 0.02, TV_SHORT: 0.01, OVA: 0, SPECIAL: -0.03, MUSIC: -0.2 };

function scoreCandidate(query, m, index) {
  const titles = [m.title?.english, m.title?.romaji, ...(m.synonyms ?? [])].filter(Boolean);
  const best = Math.max(0, ...titles.map((t) => similarity(query, t)));
  return best + (FORMAT_BONUS[m.format] ?? 0) + Math.max(0, 0.03 - index * 0.01);
}

async function searchAnime(query) {
  let data = await anilist(SEARCH_Q, { q: query });
  let media = data?.Page?.media ?? [];
  // AniList neumí hledat s diakritikou a apostrofy ("Rozé", "God's") – zkusíme to bez nich.
  const plain = query.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[’'`]/g, "");
  if (!media.length && plain !== query) {
    data = await anilist(SEARCH_Q, { q: plain });
    media = data?.Page?.media ?? [];
  }
  const ranked = media
    .map((m, i) => ({ m, score: scoreCandidate(query, m, i) }))
    .sort((a, b) => b.score - a.score);
  if (!ranked.length) return { id: null, title: null, score: 0, alternatives: [] };
  const top = ranked[0];
  return {
    id: top.m.id,
    title: top.m.title.english ?? top.m.title.romaji,
    year: top.m.seasonYear ?? null,
    format: top.m.format ?? null,
    score: Math.round(top.score * 100) / 100,
    alternatives: ranked.slice(1, 4).map((r) => ({ id: r.m.id, title: r.m.title.english ?? r.m.title.romaji, year: r.m.seasonYear ?? null })),
  };
}

function cleanCharacter(edge) {
  const n = edge.node;
  const img = n.image?.large ?? "";
  if (!img || /default\.jpg$/.test(img)) return null;
  return {
    id: n.id,
    name: n.name?.full ?? "",
    native: n.name?.native ?? null,
    alt: (n.name?.alternative ?? []).filter((x) => x && x.length < 40).slice(0, 3),
    image: img,
    role: edge.role,
    gender: n.gender ?? null,
    favourites: n.favourites ?? 0,
  };
}

function cleanMedia(m) {
  const latin = (s) => /^[\x00-\u024f\s\p{P}\p{S}\d]+$/u.test(s);
  return {
    id: m.id,
    idMal: m.idMal ?? null,
    title: m.title.english ?? m.title.romaji,
    romaji: m.title.romaji,
    english: m.title.english ?? null,
    native: m.title.native ?? null,
    synonyms: (m.synonyms ?? []).filter((s) => latin(s)).slice(0, 8),
    format: m.format ?? null,
    status: m.status ?? null,
    episodes: m.episodes ?? null,
    duration: m.duration ?? null,
    season: m.season ?? null,
    year: m.seasonYear ?? m.startDate?.year ?? null,
    genres: m.genres ?? [],
    tags: (m.tags ?? [])
      .filter((t) => !t.isMediaSpoiler && !t.isGeneralSpoiler && t.rank >= 50)
      .sort((a, b) => b.rank - a.rank)
      .slice(0, 15)
      .map((t) => t.name),
    studios: (m.studios?.nodes ?? []).map((s) => s.name),
    score: m.averageScore ?? null,
    popularity: m.popularity ?? 0,
    favourites: m.favourites ?? 0,
    source: m.source ?? null,
    country: m.countryOfOrigin ?? null,
    cover: m.coverImage?.extraLarge ?? m.coverImage?.large ?? null,
    color: m.coverImage?.color ?? null,
    banner: m.bannerImage ?? null,
    characters: (m.characters?.edges ?? []).map(cleanCharacter).filter(Boolean),
  };
}

// ---------- AnimeThemes (GraphQL API, hledání podle AniList ID) ----------

const THEMES_ENDPOINTS = ["https://graphql.animethemes.moe/", "https://rs.animethemes.moe/graphql"];
const THEMES_BATCH = 8;

// AnimeThemes pole občas přejmenuje (prosinec 2026: findAnimeByExternalSite → filter…, animethemes → …),
// takže se nejdřív zeptáme na schéma a dotaz složíme podle něj. Výsledek má pořád stejné názvy (aliasy).
const SCHEMA_Q = `{ __schema { queryType { name } types { name fields { name type { kind name ofType { kind name ofType { kind name ofType { kind name } } } } } } } }`;
let themesQ = null;

const baseType = (t) => (t?.ofType ? baseType(t.ofType) : t?.name);

export function buildThemesQuery(schema) {
  const types = new Map(schema.types.map((t) => [t.name, t.fields ?? []]));
  // Pole typu podle vzoru. Vrací "alias: jméno" a typ, na který vede (přes nodes / edges, když je tam stránkování).
  const pick = (type, alias, re) => {
    const f = types.get(type)?.find((x) => x.name === alias) ?? types.get(type)?.find((x) => re.test(x.name));
    if (!f) throw new Error(`typ ${type} nemá ${alias} (má: ${(types.get(type) ?? []).map((x) => x.name).join(", ")})`);
    return { head: f.name === alias ? alias : `${alias}: ${f.name}`, type: baseType(f.type) };
  };
  const opt = (type, alias, re = /$^/) => {
    try {
      return pick(type, alias, re).head;
    } catch {
      return "";
    }
  };
  // Seznam: buď rovnou pole, nebo { nodes { … } }.
  const list = (ref, body) => (types.get(ref.type)?.some((x) => x.name === "nodes") ? `${ref.head} { nodes { ${body(baseType(types.get(ref.type).find((x) => x.name === "nodes").type))} } }` : `${ref.head} { ${body(ref.type)} }`);

  const root = pick(schema.queryType.name, "found", /AnimeByExternalSite$/);
  const themes = pick(root.type, "animethemes", /^(anime)?themes$/i);
  const resources = pick(root.type, "resources", /resources/i);
  const performers = (T) => {
    const p = pick(T, "performances", /^(staff|performances|performers|artists)$/i);
    return list(p, (P) => `${opt(P, "as")} ${opt(P, "role")} artist { name { main } }`);
  };
  const theme = (T) => {
    const song = pick(T, "song", /^song$/i);
    const entries = pick(T, "animethemeentries", /entries$/i);
    const own = types.get(T)?.some((x) => x.name === "staff") ? "staff { role artist { name { main } } }" : "";
    return `type sequence ${opt(T, "slug")} ${own} ${song.head} { title { romaji } ${performers(song.type)} }
      ${list(entries, (E) => `${opt(E, "version")} ${opt(E, "episodes")} ${opt(E, "spoiler")} ${opt(E, "nsfw")} ${list(pick(E, "videos", /videos$/i), (V) => `${opt(V, "basename")} link resolution ${opt(V, "nc")} audio { link }`)}`)}`;
  };
  return `query ($ids: [Int!]) { ${root.head}(site: ANILIST, id: $ids) { ${list(resources, () => "site externalId")} ${list(themes, theme)} } }`;
}

async function themesQuery(endpoint) {
  if (themesQ) return themesQ;
  const res = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": "anime-silvestr-party-quiz" }, body: JSON.stringify({ query: SCHEMA_Q }) });
  const schema = (await res.json())?.data?.__schema;
  if (!schema) throw new Error("schéma nedostupné");
  for (const t of schema.types) if (/^(Anime|Theme|Entry|Song|SongStaff|Video|Audio)$/.test(t.name) && t.fields) log(`  schéma ${t.name}: ${t.fields.map((f) => `${f.name}:${baseType(f.type)}`).join(" ")}`);
  themesQ = buildThemesQuery(schema);
  log(`  dotaz: ${themesQ}`);
  return themesQ;
}

const nodes = (x) => (Array.isArray(x) ? x : x?.nodes ?? []);

async function themesGql(variables) {
  for (const endpoint of THEMES_ENDPOINTS) {
    for (let attempt = 0; attempt < 3; attempt++) {
      let res;
      try {
        res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": "anime-silvestr-party-quiz" },
          body: JSON.stringify({ query: await themesQuery(endpoint), variables }),
        });
      } catch (e) {
        log(`  AnimeThemes síťová chyba (${e.message})…`);
        await sleep(3000);
        continue;
      }
      if (res.status === 429 || res.status >= 500) {
        const wait = Math.min(30, Number(res.headers.get("retry-after") ?? 5)) * 1000;
        log(`  AnimeThemes ${res.status}, čekám ${Math.round(wait / 1000)} s…`);
        await sleep(wait);
        continue;
      }
      const json = await res.json().catch(() => null);
      await sleep(THEMES_DELAY);
      if (json?.data) return json.data;
      log(`  AnimeThemes chyba: ${JSON.stringify(json?.errors ?? json).slice(0, 600)}`);
      break;
    }
  }
  return null;
}

function pickVideo(videos) {
  if (!videos?.length) return null;
  // Bez titulků (nc = creditless) je pro hádání lepší – nejsou vidět jména autorů.
  const sorted = [...videos].sort((a, b) => Number(!!b.nc) - Number(!!a.nc) || (b.resolution ?? 0) - (a.resolution ?? 0));
  return sorted.find((v) => (v.resolution ?? 0) <= 720) ?? sorted[0];
}

function cleanThemes(anime) {
  return nodes(anime.animethemes)
    .map((t) => {
      const entries = [...nodes(t.animethemeentries)].sort((a, b) => (a.version ?? 1) - (b.version ?? 1));
      const entry = entries[0];
      const video = pickVideo(nodes(entry?.videos));
      return {
        type: t.type === "ED" ? "ED" : "OP",
        sequence: t.sequence ?? 1,
        slug: t.slug ?? `${t.type}${t.sequence ?? ""}`,
        song: t.song?.title?.romaji ?? null,
        // V „staff“ jsou i skladatelé a textaři, ty hra neukazuje.
        artists: [...nodes(t.song?.performances), ...nodes(t.staff)].filter((p) => !/compos|lyric|arrang|produc|writ/i.test(p.role ?? "")).map((p) => p.as || p.artist?.name?.main).filter(Boolean),
        episodes: entry?.episodes ?? null,
        spoiler: !!entry?.spoiler,
        nsfw: !!entry?.nsfw,
        audio: video?.audio?.link ?? null,
        video: video?.link ?? null,
      };
    })
    .filter((t) => (t.type === "OP" || t.type === "ED") && (t.audio || t.video));
}

/** Vrátí mapu AniList ID -> openingy/endingy. Chybějící ID = AnimeThemes je nemá (prázdné pole). Null = selhalo. */
async function fetchThemesBatch(ids) {
  const data = await themesGql({ ids });
  if (!data) return null;
  const out = new Map(ids.map((id) => [id, []]));
  log(`  role: ${[...new Set(nodes(data.found).flatMap((a) => nodes(a.animethemes)).flatMap((t) => nodes(t.song?.performances)).map((p) => p.role))].join(", ")}`);
  for (const anime of nodes(data.found)) {
    const themes = cleanThemes(anime);
    for (const r of nodes(anime.resources)) {
      if (r.site === "ANILIST" && out.has(r.externalId)) out.set(r.externalId, [...out.get(r.externalId), ...themes]);
    }
  }
  return out;
}

// ---------- Hlavní běh ----------

async function main() {
  const files = (await fs.readdir(LISTS_DIR)).filter((f) => f.endsWith(".txt")).sort();
  const people = [];
  const entries = []; // { person, raw, key }
  for (const f of files) {
    const person = f.replace(/\.txt$/, "");
    people.push(person);
    const items = parseList(await fs.readFile(path.join(LISTS_DIR, f), "utf8"));
    for (const raw of items) entries.push({ person, raw, key: normalize(raw) });
    log(`📄 ${person}: ${items.length} anime`);
  }

  const overridesFile = await readJson(OVERRIDES, { match: {} });
  const overrides = new Map(Object.entries(overridesFile.match ?? {}).map(([k, v]) => [normalize(k), v]));
  const matchCache = await readJson(MATCH_CACHE, {});
  const themeCache = await readJson(THEME_CACHE, {});

  const uniqueKeys = [...new Map(entries.map((e) => [e.key, e.raw])).entries()];
  log(`🔎 ${uniqueKeys.length} různých názvů`);

  if (OFFLINE) {
    const cached = uniqueKeys.filter(([k]) => overrides.has(k) || matchCache[k]).length;
    log(`(offline) v cache/overrides je ${cached}, nových k vyhledání ${uniqueKeys.length - cached}`);
    return;
  }

  // 1) Spárování názvů
  let n = 0;
  for (const [key, raw] of uniqueKeys) {
    n++;
    if (overrides.has(key)) continue;
    if (matchCache[key]?.id !== undefined && matchCache[key]?.query === raw) continue;
    log(`  [${n}/${uniqueKeys.length}] hledám „${raw}“`);
    matchCache[key] = { query: raw, ...(await searchAnime(raw)) };
    await writeJson(MATCH_CACHE, matchCache);
  }

  const idOf = (key) => (overrides.has(key) ? overrides.get(key) : matchCache[key]?.id ?? null);

  // 2) Kdo co viděl
  const seen = new Map(); // id -> Set(person)
  for (const e of entries) {
    const id = idOf(e.key);
    if (!id) continue;
    if (!seen.has(id)) seen.set(id, new Set());
    seen.get(id).add(e.person);
  }
  const ids = [...seen.keys()];
  log(`🎯 ${ids.length} různých anime`);

  // 3) Detaily z AniListu
  const details = new Map();
  for (let i = 0; i < ids.length; i += 10) {
    const chunk = ids.slice(i, i + 10);
    log(`  detaily ${i + 1}–${i + chunk.length}/${ids.length}`);
    const data = await anilist(DETAIL_Q, { ids: chunk });
    for (const m of data?.Page?.media ?? []) details.set(m.id, cleanMedia(m));
  }

  // 4) Openingy a endingy (po dávkách; když AnimeThemes nejede, pokračujeme bez nich)
  let seasons = new Map();
  const pics = new Map(); // id -> Map(id řady -> { cover, banner })
  try {
    seasons = await fetchSeasons(ids, pics);
  } catch (e) {
    log(`  ⚠️ další řady se nepodařilo zjistit (${e.message}), nechávám ty z minula`);
    const old = await readJson(OUT, { anime: [] });
    for (const a of old.anime) {
      seasons.set(a.id, a.seasons ?? []);
      pics.set(a.id, new Map((a.pics ?? []).map((x, i) => [i, x])));
    }
  }
  const themeIds = [...ids, ...[...seasons.values()].flat().map((x) => x.id)];
  const missing = themeIds.filter((id) => FORCE_THEMES || !Array.isArray(themeCache[id]));
  let failedInRow = 0;
  for (let i = 0; i < missing.length; i += THEMES_BATCH) {
    if (failedInRow >= 3) {
      log("  ⚠️ AnimeThemes teď neodpovídá, openingy doplním při dalším běhu");
      break;
    }
    const chunk = missing.slice(i, i + THEMES_BATCH);
    log(`  openingy ${i + 1}–${i + chunk.length}/${missing.length}`);
    const res = await fetchThemesBatch(chunk);
    if (!res) {
      failedInRow++;
      continue;
    }
    failedInRow = 0;
    for (const [id, themes] of res) themeCache[id] = themes;
    await writeJson(THEME_CACHE, themeCache);
  }
  await writeJson(THEME_CACHE, themeCache);
  const themed = ids.filter((id) => themeCache[id]?.length).length;

  /** Openingy anime i jeho dalších řad (ty mají navíc `from` = název řady). Stejná písnička jen jednou. */
  const allThemes = (id) => {
    const out = [...(themeCache[id] ?? [])];
    const key = (t) => `${t.type}:${normalize(t.song ?? t.slug)}`;
    const have = new Set(out.map(key));
    for (const x of seasons.get(id) ?? [])
      for (const t of themeCache[x.id] ?? []) {
        if (!t.song || have.has(key(t))) continue;
        have.add(key(t));
        out.push({ ...t, from: x.title });
      }
    return out;
  };

  // 5) Výstup
  const anime = ids
    .filter((id) => details.has(id))
    .map((id) => ({ ...details.get(id), themes: allThemes(id), seasons: seasons.get(id) ?? [], pics: [...(pics.get(id)?.values() ?? [])].filter((x) => x.cover || x.banner).slice(0, 12), seenBy: [...seen.get(id)].sort() }))
    .sort((a, b) => b.seenBy.length - a.seenBy.length || b.popularity - a.popularity);

  await writeJson(OUT, { generatedAt: new Date().toISOString(), people, anime }, false);
  log(`✅ data/anime.json: ${anime.length} anime, ${themed} s openingy`);

  // 6) Report
  const tierOf = (c) => (c >= 4 ? "známé" : c >= 2 ? "střední" : "niche");
  const counts = { niche: 0, střední: 0, známé: 0 };
  for (const a of anime) counts[tierOf(a.seenBy.length)]++;
  const byId = new Map(anime.map((a) => [a.id, a]));
  const lines = [
    "# Report párování anime listů",
    "",
    `Vygenerováno: ${new Date().toISOString()}`,
    "",
    `Lidé: ${people.join(", ")} · Anime celkem: **${anime.length}** · s openingy/endingy: **${themed}**`,
    "",
    `Obtížnost: niche (1 člověk) **${counts.niche}** · střední (2–3) **${counts["střední"]}** · známé (4+) **${counts["známé"]}**`,
    "",
    "Špatné spárování opravíš v `data/overrides.json`: název z listu → AniList ID (z adresy anilist.co/anime/ID), nebo `null` = přeskočit.",
    "",
  ];
  const warn = [];
  for (const person of people) {
    lines.push(`## ${person}`, "", "| Z listu | Spárováno | Skóre |", "|---|---|---|");
    for (const e of entries.filter((x) => x.person === person)) {
      const id = idOf(e.key);
      const a = id ? byId.get(id) : null;
      const c = matchCache[e.key];
      const fromOverride = overrides.has(e.key);
      let mark = "";
      if (fromOverride) mark = id ? "✍️ ručně" : "⏭️ přeskočeno";
      else if (!id) mark = "❌ nenalezeno";
      else if ((c?.score ?? 0) < LOW_SCORE) mark = `⚠️ ${c.score}`;
      else mark = String(c?.score ?? "");
      if (mark.startsWith("⚠️") || mark.startsWith("❌")) warn.push({ person, raw: e.raw, a, c });
      const target = a ? `[${a.title}](https://anilist.co/anime/${a.id}) (${a.year ?? "?"}, ${a.format ?? "?"})` : "—";
      lines.push(`| ${e.raw.replace(/\|/g, "/")} | ${target} | ${mark} |`);
    }
    lines.push("");
  }
  if (warn.length) {
    lines.push("## ⚠️ K ověření", "");
    for (const w of warn) {
      const alts = (w.c?.alternatives ?? []).map((x) => `[${x.title}](https://anilist.co/anime/${x.id})`).join(", ");
      lines.push(`- **${w.raw}** (${w.person}) → ${w.a ? w.a.title : "nic"}${alts ? ` · další možnosti: ${alts}` : ""}`);
    }
    lines.push("");
  }
  await fs.writeFile(REPORT, lines.join("\n"));
  log(`📝 data/REPORT.md (${warn.length} k ověření)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
