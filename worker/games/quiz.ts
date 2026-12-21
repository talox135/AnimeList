// Zkušební kvíz se 4 možnostmi (Kahoot styl). Je to zároveň jádro,
// na kterém později pojede třeba "Poznej opening" ve 4-možnostovém režimu.
import type { QuizSettings, QuizStage, QuizView } from "../../shared/protocol";

interface Question {
  prompt: string;
  options: string[];
  correct: number;
}

// Pár testovacích otázek. Pravá odpověď je vždy první, server je při startu zamíchá.
const SAMPLE: { prompt: string; options: [string, string, string, string] }[] = [
  { prompt: "Jak se jmenuje kapitán Slaměných klobouků?", options: ["Monkey D. Luffy", "Roronoa Zoro", "Portgas D. Ace", "Trafalgar Law"] },
  { prompt: "Které studio animovalo Jujutsu Kaisen?", options: ["MAPPA", "ufotable", "Wit Studio", "Bones"] },
  { prompt: "Jak se jmenuje démon zapečetěný v Narutovi?", options: ["Kurama", "Shukaku", "Gyuki", "Matatabi"] },
  { prompt: "Kolik Dragon Ballů je potřeba k přivolání Shenlonga?", options: ["7", "5", "9", "12"] },
  { prompt: "Který shinigami upustil Death Note do lidského světa?", options: ["Ryuk", "Rem", "Sidoh", "Gelus"] },
  { prompt: "Kdo je autorem mangy Attack on Titan?", options: ["Hajime Isayama", "Eiichiro Oda", "Masashi Kishimoto", "Tite Kubo"] },
  { prompt: "Jak se jmenuje hlavní hrdina Demon Slayer?", options: ["Tanjiro Kamado", "Zenitsu Agatsuma", "Inosuke Hashibira", "Giyu Tomioka"] },
  { prompt: "Jakou barvu mají vlasy Satorua Goja?", options: ["Bílou", "Černou", "Modrou", "Růžovou"] },
  { prompt: "Jak se jmenuje pes v Cowboy Bebop?", options: ["Ein", "Ichi", "Akamaru", "Pakkun"] },
  { prompt: "Jakou schopnost má Anya ve SPY×FAMILY?", options: ["Čte myšlenky", "Vidí budoucnost", "Teleportuje se", "Je nesmrtelná"] },
];

export interface QuizState {
  kind: "quiz";
  questions: Question[];
  index: number;
  stage: QuizStage;
  durationMs: number;
  deadline: number | null;
  remainingMs: number | null;
  answers: Record<string, { choice: number; leftMs: number; by: string }>; // teamId -> odpověď (leftMs = kolik času zbývalo)
  lastPoints: Record<string, number> | null;
  gameScores: Record<string, number>;
}

function shuffled<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function startQuiz(settings: QuizSettings, now: number): QuizState {
  const count = Math.max(1, Math.min(SAMPLE.length, Math.round(settings.count)));
  const seconds = Math.max(5, Math.min(120, Math.round(settings.seconds)));
  const questions = shuffled(SAMPLE)
    .slice(0, count)
    .map((q) => {
      const order = shuffled([0, 1, 2, 3]);
      return { prompt: q.prompt, options: order.map((i) => q.options[i]), correct: order.indexOf(0) };
    });
  const durationMs = seconds * 1000;
  return {
    kind: "quiz",
    questions,
    index: 0,
    stage: "question",
    durationMs,
    deadline: now + durationMs,
    remainingMs: null,
    answers: {},
    lastPoints: null,
    gameScores: {},
  };
}

/** Uloží odpověď týmu. Vrací true, když se stav změnil. */
export function quizAnswer(s: QuizState, teamId: string, playerId: string, choice: number, now: number): boolean {
  if (s.stage !== "question" || s.deadline === null) return false; // neběží nebo je pauza
  if (now > s.deadline) return false;
  if (s.answers[teamId]) return false; // tým už odpověděl
  const q = s.questions[s.index];
  if (!Number.isInteger(choice) || choice < 0 || choice >= q.options.length) return false;
  s.answers[teamId] = { choice, leftMs: Math.max(0, s.deadline - now), by: playerId };
  return true;
}

/** Odhalí odpověď a spočítá body. Vrací body podle týmu za tuto otázku. */
export function quizReveal(s: QuizState): Record<string, number> {
  if (s.stage !== "question") return {};
  const q = s.questions[s.index];
  const points: Record<string, number> = {};
  for (const [teamId, a] of Object.entries(s.answers)) {
    if (a.choice !== q.correct) {
      points[teamId] = 0;
      continue;
    }
    const left = Math.max(0, Math.min(s.durationMs, a.leftMs));
    points[teamId] = Math.round(500 + 500 * (left / s.durationMs)); // 500–1000 podle rychlosti
  }
  for (const [teamId, p] of Object.entries(points)) s.gameScores[teamId] = (s.gameScores[teamId] ?? 0) + p;
  s.lastPoints = points;
  s.stage = "reveal";
  s.deadline = null;
  s.remainingMs = null;
  return points;
}

export function quizNext(s: QuizState, now: number): void {
  if (s.stage === "reveal") {
    if (s.index + 1 >= s.questions.length) {
      s.stage = "final";
      return;
    }
    s.index += 1;
    s.stage = "question";
    s.answers = {};
    s.lastPoints = null;
    s.deadline = now + s.durationMs;
    s.remainingMs = null;
  }
}

export function quizPause(s: QuizState, now: number): void {
  if (s.stage === "question" && s.deadline !== null) {
    s.remainingMs = Math.max(0, s.deadline - now);
    s.deadline = null;
  }
}

export function quizResume(s: QuizState, now: number): void {
  if (s.stage === "question" && s.deadline === null) {
    const remaining = s.remainingMs ?? s.durationMs;
    s.deadline = now + remaining;
    s.remainingMs = null;
  }
}

export function quizAddTime(s: QuizState, seconds: number, now: number): void {
  if (s.stage !== "question") return;
  const ms = Math.max(1, Math.min(120, seconds)) * 1000;
  if (s.deadline !== null) s.deadline = Math.max(s.deadline, now) + ms;
  else if (s.remainingMs !== null) s.remainingMs += ms;
}

export function quizAllAnswered(s: QuizState, activeTeamIds: string[]): boolean {
  if (s.stage !== "question" || activeTeamIds.length === 0) return false;
  return activeTeamIds.every((id) => s.answers[id]);
}

export function quizView(
  s: QuizState,
  opts: { myTeamId: string | null; showCorrect: boolean; nameOf: (id: string) => string },
): QuizView {
  const q = s.questions[s.index];
  const revealed = s.stage !== "question";
  const mine = opts.myTeamId ? s.answers[opts.myTeamId] : undefined;
  let counts: number[] | null = null;
  if (revealed) {
    counts = q.options.map(() => 0);
    for (const a of Object.values(s.answers)) counts[a.choice] += 1;
  }
  return {
    kind: "quiz",
    stage: s.stage,
    index: s.index,
    total: s.questions.length,
    prompt: q.prompt,
    options: q.options,
    durationMs: s.durationMs,
    deadline: s.deadline,
    remainingMs: s.remainingMs,
    answeredTeamIds: Object.keys(s.answers),
    myTeamId: opts.myTeamId,
    myAnswer: mine ? mine.choice : null,
    myAnswerBy: mine ? opts.nameOf(mine.by) : null,
    correct: revealed || opts.showCorrect ? q.correct : null,
    counts,
    lastPoints: revealed ? s.lastPoints : null,
    gameScores: s.gameScores,
  };
}
