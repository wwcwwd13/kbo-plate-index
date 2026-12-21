import { KBO_TEAMS, ratingOrder } from "./otherStats.js";
import { DEFAULT_COMPARISON_TEAM, TEAM_FOREIGN_PRESET, ROTATION_PRESET, teamDraftPresetId } from "./comparisonSelection.js";
import { teamDraftClasses } from "./content/teamDraftClasses.js";

const foreignContracts = new Set(["자유선발", "아시아쿼터", "부상 대체"]);

const trades2026 = [
  {
    tradeDate: "2026-04-14",
    label: "손아섭 ↔ 이교훈",
    description: "손아섭 한화 → 두산 / 이교훈과 현금 1억 5천만 원 두산 → 한화",
    playerIds: ["player:kbo:77532:batter", "player:kbo:69205:pitcher"]
  },
  {
    tradeDate: "2026-05-06",
    label: "박계범 ↔ 류승민",
    description: "박계범 두산 → 삼성 / 류승민 삼성 → 두산",
    playerIds: ["player:kbo:64468:batter", "player:kbo:53404:batter"]
  },
  {
    tradeDate: "2026-07-23",
    label: "하주석 ↔ 이형범",
    description: "하주석 한화 → KIA / 이형범 KIA → 한화",
    playerIds: ["player:kbo:62700:batter", "player:kbo:62951:pitcher"]
  },
  {
    tradeDate: "2026-11-20",
    label: "임지열 ↔ 정철원",
    description: "임지열 키움 → 롯데 / 정철원 롯데 → 키움",
    playerIds: ["player:kbo:64340:batter", "player:kbo:68242:pitcher"]
  },
  {
    tradeDate: "2026-12-21",
    label: "배정대 ↔ 김기연·천현재",
    description: "배정대 KT → 두산 / 김기연·천현재 두산 → KT",
    playerIds: ["player:kbo:64166:batter", "player:kbo:66112:batter", "player:kbo:52208:batter"]
  }
];

// A drafted player can have a KBO identity but no rating snapshot yet.
export function includeDraftPicks(players, draftClasses = []) {
  if (!players.length) return players;
  const ids = new Set(players.map((player) => player.playerId));
  const unrated = [];
  for (const { name, team, playerId } of [...draftClasses, ...teamDraftClasses].flatMap((draft) => draft.picks)) {
    if (ids.has(playerId)) continue;
    ids.add(playerId);
    const [, , shortId, roleCode] = playerId.split(":");
    const role = roleCode === "pitcher" ? "투수" : "타자";
    unrated.push({ playerId, name, team, shortId, role, detail: `${team} 지명 · ${role}`, rating: null });
  }
  return players.concat(unrated);
}

// Keep players who appeared in the original lineups selectable even if the
// current ratings roster no longer lists them or they have no modeled PA yet.
export function includeGameParticipants(players, groups) {
  const byId = new Map(players.map((player) => [player.playerId, player]));
  for (const entries of [groups?.rotations, groups?.domesticOpeners]) {
    for (const { playerId, name, team } of entries ?? []) {
      if (!playerId || !name || byId.has(playerId)) continue;
      const shortId = playerId.match(/^player:kbo:(\d+):/)?.[1] ?? playerId;
      byId.set(playerId, { playerId, shortId, name, team, role: "투수", detail: `${team} 경기 당시 · 투수 · ${shortId}`, rating: null });
    }
  }
  return [...byId.values()];
}

function recordedGroup(rows, describe) {
  const entries = rows ?? [];
  return {
    playerIds: entries.map((row) => row.playerId),
    entryNotes: new Map(entries.map((row) => [row.playerId, describe(row)])),
    recordsUnavailable: !Array.isArray(rows)
  };
}

function clubLeaders(players) {
  const ranked = players.filter((player) => !player.released && Number.isFinite(player.rating))
    .sort((a, b) => ratingOrder(a, b) || a.playerId.localeCompare(b.playerId));
  const leaders = KBO_TEAMS.map((team) => ranked.find((player) => player.team === team));
  return {
    playerIds: leaders.filter(Boolean).map((player) => player.playerId),
    missingTeams: KBO_TEAMS.filter((_, index) => !leaders[index])
  };
}

export function buildComparisonPresets(players, season, {
  preview = false, comparisonGroups = null, comparisonTeam = DEFAULT_COMPARISON_TEAM
} = {}) {
  const openers = comparisonGroups?.domesticOpeners;
  const domesticOpeners = openers && KBO_TEAMS.map((team) => openers.find((row) => row.team === team)).filter(Boolean);
  const rotation = comparisonGroups?.rotations?.filter((row) => row.team === comparisonTeam).slice(0, 5);
  const foreign = players.filter((p) => foreignContracts.has(p.contractType)).sort(ratingOrder);
  const foreignHitters = KBO_TEAMS.map((team) => foreign.find((p) => p.team === team && p.role === "타자" && p.contractType === "자유선발" && !p.released));
  const teamForeign = foreign.filter((p) => p.team === comparisonTeam);
  const quota = KBO_TEAMS.flatMap((team) => foreign.filter((p) => p.team === team && p.contractType === "아시아쿼터"));
  const formerClubs = new Map((comparisonGroups?.foreignFormerClubs ?? [])
    .filter((row) => row.team === comparisonTeam && foreign.some((p) => p.playerId === row.playerId && p.team !== row.team))
    .map(({ playerId, team, releaseDate }) => [playerId, { team, released: true, releaseDate }]));
  return [
    ...(comparisonGroups?.draftClasses ?? []).map((draft) => ({
      id: `draft-${draft.year}-r1`, label: `${draft.year} 신인 1라운드`,
      description: `${draft.year} 신인 드래프트 1라운드 지명 순서입니다. 그래프는 선택한 시즌의 폼을 표시합니다.`,
      sourceUrl: draft.sourceUrl,
      playerIds: draft.picks.map((pick) => pick.playerId)
    })),
    {
      id: "domestic-aces", label: "각구단 국내 1선발",
      description: `${season}년 1군 정규시즌에 각 구단에서 가장 먼저 선발 등판한 국내 투수입니다.`,
      emptyMessage: "이 시즌의 국내 투수 선발 등판 기록이 없습니다.",
      missingTeams: domesticOpeners?.length ? KBO_TEAMS.filter((team) => !domesticOpeners.some((row) => row.team === team)) : [],
      ...recordedGroup(domesticOpeners, (row) => `${row.team} · ${row.date.slice(5).replace("-", ".")}`)
    },
    {
      id: "top-batters", label: "각구단 최고 타자",
      description: `각 구단의 타자 중 ${preview ? "시작 폼" : String(season) === "2026" ? "시즌 최종 폼" : "현재 폼"}이 가장 높은 선수입니다. 소속 말소 선수는 제외합니다.`,
      ...clubLeaders(players.filter((p) => p.role === "타자"))
    },
    {
      id: "foreign-hitters", label: "각구단 외국인 타자",
      description: "10개 구단에서 자유선발 계약으로 소속된 외국인 타자를 한 명씩 비교합니다.",
      playerIds: foreignHitters.filter(Boolean).map((p) => p.playerId),
      missingTeams: KBO_TEAMS.filter((_, index) => !foreignHitters[index])
    },
    {
      id: "asia-quota", label: "10구단 아시아쿼터",
      description: "선택한 시즌의 10개 구단 아시아쿼터 선수를 비교합니다. 소속 말소 선수도 포함합니다.",
      emptyMessage: "이 시즌의 아시아쿼터 명단이 없습니다.",
      playerIds: quota.map((p) => p.playerId),
      missingTeams: KBO_TEAMS.filter((team) => !quota.some((p) => p.team === team)),
      entryNotes: new Map(quota.map((p) => [p.playerId, p.team]))
    },
    ...teamDraftClasses.map(({ year, picks, sourceUrl }) => ({
      id: teamDraftPresetId(year), label: `${year} 신인`,
      description: `${comparisonTeam}의 ${year} 신인 드래프트 전체 지명 명단입니다. 그래프는 선택한 시즌의 폼을 표시합니다.`,
      sourceUrl,
      playerIds: picks.filter((pick) => pick.team === comparisonTeam).map((pick) => pick.playerId)
    })),
    {
      id: TEAM_FOREIGN_PRESET, label: "외국인 전체",
      description: `${comparisonTeam}의 자유선발, 아시아쿼터, 부상 대체 선수를 비교합니다. 소속 말소 선수도 포함합니다.`,
      emptyMessage: `${comparisonTeam}에 비교할 외국인 선수가 없습니다.`,
      playerIds: [...teamForeign.map((p) => p.playerId), ...formerClubs.keys()],
      playerOverrides: formerClubs
    },
    {
      id: ROTATION_PRESET, label: "선발 5인",
      description: `${season}년 1군 정규시즌에서 해당 구단 소속으로 선발 등판한 횟수가 많은 투수부터 최대 5명을 비교합니다.`,
      emptyMessage: KBO_TEAMS.includes(comparisonTeam)
        ? `${comparisonTeam}의 이 시즌 정규시즌 선발 등판 기록이 없습니다.` : "비교할 구단을 선택해 주세요.",
      ...recordedGroup(rotation, (row) => `${row.starts}선발`)
    },
    ...trades2026.map((trade) => ({ ...trade, id: `trade-${trade.tradeDate}`, category: "trade" }))
  ];
}
