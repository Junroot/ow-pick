// 화면과 상관없는 로직. 브라우저와 node --test가 함께 쓴다.

export const TIERS = ["bronze", "silver", "gold", "platinum", "emerald", "diamond", "master", "grandmaster"];
export const ROLES = ["tank", "damage", "support"];
export const TIER_LABELS = {
  bronze: "브론즈",
  silver: "실버",
  gold: "골드",
  platinum: "플래티넘",
  emerald: "에메랄드",
  diamond: "다이아몬드",
  master: "마스터",
  grandmaster: "그랜드마스터 및 챔피언",
};
export const ROLE_LABELS = { tank: "돌격", damage: "공격", support: "지원", other: "기타" };
export const STORAGE_KEY = "owpick.tiers";

/** 알려진 역할과 등급만 남긴다. */
function cleanTiers(value) {
  const tiers = {};
  if (!value || typeof value !== "object") return tiers;
  for (const role of ROLES) {
    if (TIERS.includes(value[role])) tiers[role] = value[role];
  }
  return tiers;
}

/** 브라우저에 저장한 등급. 저장소가 막혔거나 값이 깨졌으면 빈 등급. */
export function loadTiers(storage) {
  try {
    return cleanTiers(JSON.parse(storage.getItem(STORAGE_KEY)));
  } catch {
    return {};
  }
}

/** 저장에 성공하면 true. */
export function saveTiers(storage, tiers) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(cleanTiers(tiers)));
    return true;
  } catch {
    return false;
  }
}

/** 주소에 등급이 하나라도 있으면 그 등급(내 링크), 없으면 저장한 등급. 저장값은 건드리지 않는다. */
export function chooseTiers(search, storage) {
  const params = new URLSearchParams(search);
  const fromLink = cleanTiers(Object.fromEntries(params));
  if (Object.keys(fromLink).length > 0) return { tiers: fromLink, fromLink: true };
  return { tiers: loadTiers(storage), fromLink: false };
}

export function myLink(href, tiers) {
  const url = new URL(href);
  url.search = "";
  url.hash = "";
  const clean = cleanTiers(tiers);
  for (const role of ROLES) {
    if (clean[role]) url.searchParams.set(role, clean[role]);
  }
  return url.toString();
}

function roleResult(result, tier, role) {
  return result?.rankings?.[tier]?.roles?.[role] ?? null;
}

function lowSampleOf(result, tier) {
  return result?.rankings?.[tier]?.lowSample ?? [];
}

/**
 * 등록한 역할마다 1~3위. mapId(고른 전장)가 있고 그 전장의 순위가 있으면 1~3위는 그 전장 기준이고,
 * 같은 등급의 모든 전장 1위(overallTop)가 함께 붙는다. 전장 순위 항목에는 이름이 없어 모든 전장 순위에서 찾는다.
 */
export function myPicks(result, tiers, mapId = null) {
  const byMap = mapId ? result?.mapRankings?.[mapId] : null;
  return ROLES.filter((role) => tiers[role]).map((role) => {
    const tier = tiers[role];
    const overall = (roleResult(result, tier, role)?.ranked ?? []).slice(0, 3);
    const pick = { role, tier, lowSample: lowSampleOf(result, tier), heroes: overall };
    if (!byMap) return pick;
    const names = heroNames(result, tier);
    return {
      ...pick,
      map: mapId,
      heroes: (byMap[tier]?.[role] ?? []).slice(0, 3).map((entry, i) => ({
        ...entry,
        name: names[entry.heroId] ?? entry.heroId,
        rank: i + 1,
      })),
      overallTop: overall[0] ?? null,
    };
  });
}

function heroNames(result, tier) {
  const names = {};
  for (const role of ROLES) {
    const data = roleResult(result, tier, role);
    for (const hero of [...(data?.ranked ?? []), ...(data?.lowPick ?? [])]) names[hero.heroId] = hero.name;
  }
  return names;
}

/** 전장 고르기에 쓸 전장 유형별 목록. 전장별 순위가 없으면 빈 배열이고, 이때 전장 고르기를 숨긴다. */
export function mapGroups(result) {
  const byMap = result?.mapRankings;
  if (!byMap || typeof byMap !== "object") return [];
  return (result?.maps ?? [])
    .map((mode) => ({ id: mode.id, name: mode.name, maps: (mode.maps ?? []).filter((map) => byMap[map.id]) }))
    .filter((mode) => mode.maps.length > 0);
}

export function mapName(result, mapId) {
  for (const mode of result?.maps ?? []) {
    const found = (mode.maps ?? []).find((map) => map.id === mapId);
    if (found) return found.name;
  }
  return null;
}

/** 전장별 숫자의 날짜와, 오늘 전장별 갱신에 실패했는지. */
export function mapStatusView(result) {
  const status = result?.mapStatus ?? {};
  return { date: shortDate(status.date), failed: status.failed === true };
}

export function topTable(result) {
  return TIERS.map((tier) => {
    const cells = {};
    for (const role of ROLES) cells[role] = roleResult(result, tier, role)?.ranked?.[0] ?? null;
    return { tier, lowSample: lowSampleOf(result, tier), cells };
  });
}

export function rankingView(result, tier, role) {
  const data = roleResult(result, tier, role);
  return {
    tier,
    role,
    floor: data?.floor ?? null,
    ranked: data?.ranked ?? [],
    lowPick: data?.lowPick ?? [],
    lowSample: lowSampleOf(result, tier),
  };
}

export function counterView(counters, heroId) {
  const entry = counters?.heroes?.[heroId];
  if (!entry) return null;
  const nameOf = (id) => counters.heroes[id]?.name ?? id;
  return {
    heroId,
    name: entry.name,
    counterwatch: entry.counterwatch,
    lastChangedPatch: counters.lastChangedPatch,
    roles: ROLES.map((role) => ({
      role,
      items: (entry.counters?.[role] ?? []).map((item) => ({ heroId: item.hero, name: nameOf(item.hero), reason: item.reason })),
    })),
  };
}

/** 상성표의 상대 영웅을 오늘 결과의 역할로 묶는다. 결과에 없는 영웅은 "기타"에 둔다. */
export function enemyGroups(counters, result) {
  const roleOf = {};
  for (const tier of TIERS) {
    for (const role of ROLES) {
      const data = roleResult(result, tier, role);
      for (const hero of [...(data?.ranked ?? []), ...(data?.lowPick ?? [])]) roleOf[hero.heroId] ??= role;
    }
  }
  const groups = Object.fromEntries([...ROLES, "other"].map((role) => [role, []]));
  for (const [heroId, entry] of Object.entries(counters?.heroes ?? {})) {
    groups[roleOf[heroId] ?? "other"].push({ heroId, name: entry.name });
  }
  return [...ROLES, "other"]
    .filter((role) => groups[role].length > 0)
    .map((role) => ({ role, heroes: groups[role].sort((a, b) => a.name.localeCompare(b.name, "ko")) }));
}

/** "2026-12-09T08:03:30Z" -> "12월 9일 오후 5:03" (한국 시간, 서머타임 없음) */
export function formatKst(iso) {
  if (!iso) return null;
  const kst = new Date(new Date(iso).getTime() + 9 * 60 * 60 * 1000);
  const hour = kst.getUTCHours();
  const half = hour < 12 ? "오전" : "오후";
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  const minute = String(kst.getUTCMinutes()).padStart(2, "0");
  return `${kst.getUTCMonth() + 1}월 ${kst.getUTCDate()}일 ${half} ${hour12}:${minute}`;
}

export function statusView(result) {
  const status = result?.status ?? {};
  return {
    updated: formatKst(result?.updatedAt),
    unchanged: result?.unchanged === true,
    failed: status.failed ? { checked: formatKst(status.checkedAt), lastSuccess: formatKst(status.lastSuccessAt) } : null,
  };
}

/** "2026-12-04" -> "12월 4일" */
export function shortDate(date) {
  if (!date) return null;
  const [, month, day] = date.split("-").map(Number);
  return `${month}월 ${day}일`;
}
