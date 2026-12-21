import type { Team, TeamSize } from "../shared/protocol";

export const TEAM_NAMES = [
  "Akatsuki", "Slaměné klobouky", "Průzkumný sbor", "Hashira", "Gotei 13",
  "Fairy Tail", "Phantom Troupe", "Třída 1-A", "Jujutsu High", "Rodina Forgerových",
  "Gang Bebopu", "Shinsengumi", "Lovci démonů", "Zeppeli & spol.", "Sedm smrtelných hříchů",
  "Kaizoku", "Team 7", "Black Bulls", "Hellsing", "Sbor Kurogane",
];

export const TEAM_COLORS = [
  "#ff4d8d", "#3fb6ff", "#ffc83d", "#4ade80", "#b580ff",
  "#ff8a3d", "#2ee6d6", "#f472b6", "#a3e635", "#fb7185",
];

export interface TeamsInput {
  participantIds: string[]; // hráči, kteří hrají (pořadí podle připojení)
  names: Record<string, string>; // jména hráčů (pro solo týmy)
  size: TeamSize;
  teams: Team[];
}

function rid(): string {
  return crypto.randomUUID().slice(0, 8);
}

function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function pickName(used: Set<string>): string {
  const free = TEAM_NAMES.filter((n) => !used.has(n));
  if (free.length) return free[Math.floor(Math.random() * free.length)];
  return `Tým ${used.size + 1}`;
}

function pickColor(used: Set<string>, i: number): string {
  const free = TEAM_COLORS.filter((c) => !used.has(c));
  return free.length ? free[0] : TEAM_COLORS[i % TEAM_COLORS.length];
}

/** Solo režim: každý hráč je vlastní tým. */
function soloTeams(input: TeamsInput): Team[] {
  return input.participantIds.map((id, i) => {
    const existing = input.teams.find((t) => t.id === `p_${id}`);
    return {
      id: `p_${id}`,
      name: input.names[id] ?? "Hráč",
      color: existing?.color ?? TEAM_COLORS[i % TEAM_COLORS.length],
      memberIds: [id],
      locked: false,
    };
  });
}

/**
 * Uklidí týmy po změně hráčů: vyhodí odešlé, smaže prázdné týmy
 * a nové hráče doplní do nejmenšího nezamčeného týmu (nebo založí nový).
 */
export function normalizeTeams(input: TeamsInput): Team[] {
  if (input.size === 1) return soloTeams(input);

  const valid = new Set(input.participantIds);
  const seen = new Set<string>();
  let teams: Team[] = input.teams
    .filter((t) => !t.id.startsWith("p_"))
    .map((t) => ({
      ...t,
      memberIds: t.memberIds.filter((id) => {
        if (!valid.has(id) || seen.has(id)) return false;
        seen.add(id);
        return true;
      }),
    }))
    .filter((t) => t.memberIds.length > 0);

  for (const id of input.participantIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const candidates = teams
      .filter((t) => !t.locked && t.memberIds.length < input.size)
      .sort((a, b) => a.memberIds.length - b.memberIds.length);
    if (candidates.length) {
      candidates[0].memberIds.push(id);
    } else {
      const usedNames = new Set(teams.map((t) => t.name));
      const usedColors = new Set(teams.map((t) => t.color));
      teams = [
        ...teams,
        { id: rid(), name: pickName(usedNames), color: pickColor(usedColors, teams.length), memberIds: [id], locked: false },
      ];
    }
  }
  return teams;
}

/**
 * Náhodné promíchání. Zamčené týmy zůstanou, jak jsou,
 * všichni ostatní se rozdělí do týmů dané velikosti.
 * Když to nevychází, přebyteční hráči se přidají k posledním týmům (např. jedna trojice u dvojic).
 */
export function shuffleTeams(input: TeamsInput): Team[] {
  if (input.size === 1) return soloTeams(input);

  const valid = new Set(input.participantIds);
  const locked = input.teams
    .filter((t) => t.locked && !t.id.startsWith("p_"))
    .map((t) => ({ ...t, memberIds: t.memberIds.filter((id) => valid.has(id)) }))
    .filter((t) => t.memberIds.length > 0);
  const lockedIds = new Set(locked.flatMap((t) => t.memberIds));
  const free = shuffleInPlace(input.participantIds.filter((id) => !lockedIds.has(id)));

  const size = input.size;
  const groups: string[][] = [];
  if (free.length > 0) {
    const count = Math.max(1, Math.floor(free.length / size));
    for (let i = 0; i < count; i++) groups.push(free.slice(i * size, (i + 1) * size));
    const rest = free.slice(count * size);
    rest.forEach((id, i) => groups[groups.length - 1 - (i % groups.length)].push(id));
  }

  const usedNames = new Set(locked.map((t) => t.name));
  const usedColors = new Set(locked.map((t) => t.color));
  const fresh: Team[] = groups.map((memberIds, i) => {
    const name = pickName(usedNames);
    usedNames.add(name);
    const color = pickColor(usedColors, i);
    usedColors.add(color);
    return { id: rid(), name, color, memberIds, locked: false };
  });
  return [...locked, ...fresh];
}

/** Ruční přesun hráče do jiného (nebo nového) týmu. */
export function moveToTeam(input: TeamsInput, playerId: string, target: string | "new"): Team[] {
  if (input.size === 1) return soloTeams(input);
  let teams = input.teams.map((t) => ({ ...t, memberIds: t.memberIds.filter((id) => id !== playerId) }));
  if (target === "new") {
    const usedNames = new Set(teams.map((t) => t.name));
    const usedColors = new Set(teams.map((t) => t.color));
    teams.push({ id: rid(), name: pickName(usedNames), color: pickColor(usedColors, teams.length), memberIds: [playerId], locked: false });
  } else {
    const team = teams.find((t) => t.id === target);
    if (!team) return input.teams;
    team.memberIds.push(playerId);
  }
  teams = teams.filter((t) => t.memberIds.length > 0);
  return teams;
}
