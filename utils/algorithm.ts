export type Student = {
  name: string;
  gender: "남" | "여";
  school: string;
};

type Team = [Student, Student] | [Student, Student, Student];
export type Matching = Team[];

/*
 * 1주차, 2주차 팀을 만든다. 모든 팀은 2인이며, 인원이 홀수면 3인 팀이 1개 생긴다.
 * 아래 기준을 앞의 것부터 우선해서 최적화한다.
 *   1. 1주차에 같은 팀이었던 사람과 2주차에 다시 같은 팀이 되지 않는다.
 *   2. 2주 동안 한 번도 KAIST생과 팀을 하지 못하는 타대생 수를 최소화한다.
 *   3. 2주 동안 한 번도 이성과 팀을 하지 못하는 사람 수를 최소화한다.
 * KAIST생이 적어 2번을 모두 만족할 수 없어도 모든 학생이 두 주차 모두 배정된다.
 */

const W_REPEAT = 1_000_000;
const W_KAIST = 1_000;
const W_GENDER = 1;

export const isKaist = (s: Student) =>
  String(s.school ?? "").trim().toUpperCase() == "KAIST";

// 시드 문자열로 재현 가능한 난수 생성 (시드가 없으면 매번 다른 결과)
const makeRandom = (seed?: string) => {
  let h = 2166136261;
  const str = seed ?? `${Date.now()}-${Math.random()}`;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// 순서(perm)를 앞에서부터 2명씩 끊어 팀 번호를 매긴다. 홀수면 마지막 3명이 한 팀.
const teamIds = (perm: number[]) => {
  const n = perm.length;
  const pairs = Math.floor(n / 2);
  const id = new Array<number>(n);
  perm.forEach((p, pos) => (id[p] = Math.min(Math.floor(pos / 2), pairs - 1)));
  return id;
};

const evaluate = (students: Student[], kaist: boolean[], perms: number[][]) => {
  const n = students.length;
  const ids = perms.map(teamIds);
  // 주차별 팀 구성원 목록
  const members = ids.map((id) => {
    const t: number[][] = [];
    id.forEach((team, p) => (t[team] ??= []).push(p));
    return t;
  });
  const hasKaist = kaist.some((v) => v);
  let repeat = 0;
  let noKaist = 0;
  let noGender = 0;
  for (let i = 0; i < n; i++) {
    const m0 = members[0][ids[0][i]];
    const m1 = members[1][ids[1][i]];
    let metKaist = false;
    let metOpposite = false;
    for (const j of m0) {
      if (j == i) continue;
      if (i < j && ids[1][j] == ids[1][i]) repeat++;
      if (kaist[j]) metKaist = true;
      if (students[j].gender != students[i].gender) metOpposite = true;
    }
    for (const j of m1) {
      if (j == i) continue;
      if (kaist[j]) metKaist = true;
      if (students[j].gender != students[i].gender) metOpposite = true;
    }
    if (hasKaist && !kaist[i] && !metKaist) noKaist++;
    if (!metOpposite) noGender++;
  }
  return repeat * W_REPEAT + noKaist * W_KAIST + noGender * W_GENDER;
};

const shuffle = (arr: number[], random: () => number) => {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

// 어떤 배정으로도 넘을 수 없는 점수 하한. 이 값에 도달하면 탐색을 멈춘다.
// 2주 동안 한 사람이 만날 수 있는 상대는 주차당 1명(3인 팀이면 2명)이다.
const lowerBound = (students: Student[], kaist: boolean[]) => {
  const n = students.length;
  const extra = n % 2 == 1 ? 2 : 0; // 3인 팀은 주차마다 1명을 더 만나게 해 준다
  const shortfall = (few: number, many: number) =>
    few == 0 ? 0 : Math.max(0, many - 2 * few - extra);
  const k = kaist.filter((v) => v).length;
  const female = students.filter((s) => s.gender == "여").length;
  const male = n - female;
  const gender =
    female == 0 || male == 0 ? n : shortfall(Math.min(female, male), Math.max(female, male));
  return shortfall(k, n - k) * W_KAIST + gender * W_GENDER;
};

const toTeams = (students: Student[], perm: number[]): Matching => {
  const ids = teamIds(perm);
  const teams: Student[][] = [];
  perm.forEach((p) => (teams[ids[p]] ??= []).push(students[p]));
  // KAIST생이 있는 팀을 먼저 보여준다
  return (teams as Team[]).sort((a, b) => Number(b.some(isKaist)) - Number(a.some(isKaist)));
};

export const match = (students: Student[], seed?: string): Matching[] => {
  const n = students.length;
  if (n < 2) return [[], []];

  const random = makeRandom(seed);
  const kaist = students.map(isKaist);
  const restarts = 8;
  const steps = Math.max(20000, 3000 * n);
  const target = lowerBound(students, kaist);

  let best: number[][] = [];
  let bestCost = Infinity;

  for (let r = 0; r < restarts && bestCost > target; r++) {
    let perms = [0, 1].map(() => shuffle([...Array(n).keys()], random));
    let cost = evaluate(students, kaist, perms);
    let temp = 2 * W_KAIST;
    const cooling = Math.pow(0.01 / temp, 1 / steps);

    for (let s = 0; s < steps && cost > target; s++, temp *= cooling) {
      // 한 주차에서 두 학생의 자리를 바꿔 본다
      const w = random() < 0.5 ? 0 : 1;
      const i = Math.floor(random() * n);
      const j = Math.floor(random() * n);
      if (i == j) continue;
      const p = perms[w];
      [p[i], p[j]] = [p[j], p[i]];
      const next = evaluate(students, kaist, perms);
      if (next <= cost || random() < Math.exp((cost - next) / temp)) {
        cost = next;
        if (cost < bestCost) {
          bestCost = cost;
          best = perms.map((v) => [...v]);
        }
      } else {
        [p[i], p[j]] = [p[j], p[i]];
      }
    }
    if (cost < bestCost) {
      bestCost = cost;
      best = perms.map((v) => [...v]);
    }
  }

  return best.map((perm) => toTeams(students, perm));
};
