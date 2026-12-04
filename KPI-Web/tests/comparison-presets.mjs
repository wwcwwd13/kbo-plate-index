import assert from "node:assert/strict";
import { buildComparisonPresets, includeDraftPicks, includeGameParticipants } from "../src/comparisonPresets.js";

const starter = { playerId: "ace", name: "선발", team: "LG", role: "투수", contractType: null,
  rating: 65, isDomesticPlayer: true, pitcherUsage: { isStarter: true } };
const hitter = { playerId: "h", name: "타자", team: "LG", role: "타자", rating: 75 };
const draftId = "player:kbo:56318:pitcher";
const draftClasses = [
  { year: 2026, picks: [
    { name: "박준현", team: "키움", playerId: draftId },
    { name: "이호범", team: "삼성", playerId: "player:kbo:56441:pitcher" }
  ] },
  { year: 2025, picks: [{ name: "김동현", team: "KT", playerId: "player:kbo:55040:pitcher" }] }
];
const players = includeDraftPicks([
  starter, hitter,
  { ...starter, playerId: "asia", rating: 99, isDomesticPlayer: false, contractType: "아시아쿼터" },
  { ...starter, playerId: "foreign", rating: 98, isDomesticPlayer: false, contractType: "자유선발", released: true },
  { ...starter, playerId: "replacement", rating: 101, isDomesticPlayer: false, contractType: null },
  { ...starter, playerId: "unknown", rating: 99, isDomesticPlayer: undefined },
  { ...starter, playerId: "bullpen", rating: 97, pitcherUsage: { isStarter: false } },
  { ...hitter, playerId: "released", rating: 100, released: true },
  { ...starter, playerId: draftId, team: "두산", rating: null }
], draftClasses);
const domesticOpeners = [{ team: "LG", playerId: "ace", name: "선발", date: "2026-03-29" }];
const [draft, draft2025, aces, hitters] = buildComparisonPresets(players, "2026", { comparisonGroups: { domesticOpeners, draftClasses } });
assert.deepEqual(draft.playerIds, draftClasses[0].picks.map((pick) => pick.playerId));
assert.equal(players.filter((p) => p.playerId === draftId).length, 1);
assert.equal(players.find((p) => p.playerId === draftId).team, "두산");
assert.equal(players.find((p) => p.playerId === draft.playerIds[1]).rating, null);
assert.deepEqual(aces.playerIds, ["ace"]);
assert.equal(aces.missingTeams.length, 9);
assert.deepEqual(hitters.playerIds, ["h"]);
assert.deepEqual(draft2025.playerIds, ["player:kbo:55040:pitcher"]);
assert.ok(draft2025.playerIds.every((id) => players.some((p) => p.playerId === id)));
const opening = players.map((p) => ({ ...p, pitcherUsage: null }));
const preview = buildComparisonPresets(opening, "2027", { preview: true, comparisonGroups: { domesticOpeners: [], draftClasses } });
assert.deepEqual(preview[0].playerIds, draft.playerIds);
assert.deepEqual(preview[2].playerIds, []);
assert.equal(buildComparisonPresets(opening, "2027").find((p) => p.id === "domestic-aces").recordsUnavailable, true);

const groups = {
  foreignFormerClubs: [{ team: "삼성", playerId: "foreign", releaseDate: "2026-06-27" }],
  openingCleanup: [{ team: "삼성", playerId: hitter.playerId, name: hitter.name, battingOrder: 4 }],
  domesticOpeners: [{ team: "삼성", playerId: "historical", name: "기록투수", date: "2026-03-29" }],
  rotations: [{ team: "LG", playerId: "p", name: "LG선발", starts: 31 },
    ...Array.from({ length: 6 }, (_, index) => ({
      team: "삼성", playerId: "s" + index, name: "삼성선발" + index, starts: 27 - index
    }))]
};
const participants = includeGameParticipants(players, groups);
assert.equal(participants.find((p) => p.playerId === "h").team, "LG");
assert.equal(participants.find((p) => p.playerId === "historical").name, "기록투수");
const presetsById = (options) => Object.fromEntries(buildComparisonPresets(participants, "2026", options).map((p) => [p.id, p]));
const historical = presetsById({ comparisonGroups: groups, comparisonTeam: "삼성" });
assert.deepEqual(historical["team-foreign-trio"].playerIds, ["foreign"]);
assert.deepEqual(historical["team-foreign-trio"].playerOverrides.get("foreign"),
  { team: "삼성", released: true, releaseDate: "2026-06-27" });
assert.equal(historical["opening-cleanup"], undefined);
const lgForeign = presetsById({ comparisonTeam: "LG" })["team-foreign-trio"];
assert.deepEqual(lgForeign.playerIds, ["asia", "foreign"]);
assert.deepEqual(historical["domestic-aces"].playerIds, ["historical"]);
assert.deepEqual(historical["team-rotation"].playerIds, ["s0", "s1", "s2", "s3", "s4"]);
assert.equal(historical["team-rotation"].entryNotes.get("s4"), "23선발");
assert.deepEqual(presetsById({ comparisonGroups: groups, comparisonTeam: "LG" })["team-rotation"].playerIds, ["p"]);
const kiwoom = presetsById({ comparisonTeam: "키움" });
assert.equal(kiwoom["team-draft-2025"].playerIds.length, 14);
assert.equal(kiwoom["team-draft-2026"].playerIds.length, 13);
assert.equal(kiwoom["team-draft-2026"].playerIds[0], draftId);
assert.ok(kiwoom["team-draft-2025"].playerIds.every((id) => players.some((p) => p.playerId === id)));
assert.ok(presetsById({ comparisonTeam: "KIA" })["team-draft-2025"].playerIds.includes("player:kbo:55659:pitcher"));
const empty = buildComparisonPresets(opening, "2027", {
  preview: true, comparisonGroups: { openingCleanup: [], rotations: [] }
});
for (const preset of empty.filter(({ id }) => id === "team-rotation")) {
  assert.deepEqual(preset.playerIds, []);
  assert.equal(preset.recordsUnavailable, false);
}
assert.equal(presetsById({})["team-rotation"].recordsUnavailable, true);
