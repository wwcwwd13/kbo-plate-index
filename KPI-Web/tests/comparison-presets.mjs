import assert from "node:assert/strict";
import { buildComparisonPresets, includeDraftPicks, includeGameParticipants } from "../src/comparisonPresets.js";

const starter = { playerId: "ace", name: "선발", team: "LG", role: "투수", contractType: null,
  rating: 65, isDomesticPlayer: true, pitcherUsage: { isStarter: true } };
const hitter = { playerId: "h", name: "타자", team: "LG", role: "타자", rating: 75 };
const draftId = "player:kbo:56318:pitcher";
const players = includeDraftPicks([
  starter, hitter,
  { ...starter, playerId: "asia", rating: 99, isDomesticPlayer: false, contractType: "아시아쿼터" },
  { ...starter, playerId: "foreign", rating: 98, isDomesticPlayer: false, contractType: "자유선발", released: true },
  { ...starter, playerId: "replacement", rating: 101, isDomesticPlayer: false, contractType: null },
  { ...starter, playerId: "unknown", rating: 99, isDomesticPlayer: undefined },
  { ...starter, playerId: "bullpen", rating: 97, pitcherUsage: { isStarter: false } },
  { ...hitter, playerId: "released", rating: 100, released: true },
  { ...starter, playerId: draftId, team: "두산", rating: null }
], "2026");
const domesticOpeners = [{ team: "LG", playerId: "ace", name: "선발", date: "2026-03-29" }];
const [draft, draft2025, aces, hitters] = buildComparisonPresets(players, "2026", { comparisonGroups: { domesticOpeners } });
assert.equal(draft.playerIds.length, 10);
assert.equal(new Set(draft.playerIds).size, 10);
assert.equal(draft.playerIds[0], draftId);
assert.equal(players.filter((p) => p.playerId === draftId).length, 1);
assert.equal(players.find((p) => p.playerId === draftId).team, "두산");
assert.equal(players.find((p) => p.playerId === draft.playerIds[8]).rating, null);
assert.deepEqual(aces.playerIds, ["ace"]);
assert.equal(aces.missingTeams.length, 9);
assert.deepEqual(hitters.playerIds, ["h"]);
assert.equal(draft2025.playerIds.length, 10);
assert.equal(draft2025.playerIds[8], "player:kbo:55040:pitcher");
assert.ok(draft2025.playerIds.every((id) => players.some((p) => p.playerId === id)));
const opening = players.map((p) => ({ ...p, pitcherUsage: null }));
const preview = buildComparisonPresets(opening, "2027", { preview: true, comparisonGroups: { domesticOpeners: [] } });
assert.deepEqual(preview[0].playerIds, draft.playerIds);
assert.deepEqual(preview[2].playerIds, []);
assert.deepEqual(buildComparisonPresets(opening, "2027", { preview: true })[2].playerIds, []);

const groups = {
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
const historical = presetsById({ comparisonGroups: groups, rotationTeam: "삼성" });
assert.equal(historical["opening-cleanup"], undefined);
const lgForeign = presetsById({ rotationTeam: "LG" })["team-foreign-trio"];
assert.deepEqual(lgForeign.playerIds, ["asia", "foreign"]);
assert.equal(lgForeign.entryNotes.get("foreign"), "소속 말소");
assert.deepEqual(historical["domestic-aces"].playerIds, ["historical"]);
assert.deepEqual(historical["team-rotation"].playerIds, ["s0", "s1", "s2", "s3", "s4"]);
assert.equal(historical["team-rotation"].entryNotes.get("s4"), "23선발");
assert.deepEqual(presetsById({ comparisonGroups: groups, rotationTeam: "LG" })["team-rotation"].playerIds, ["p"]);
const empty = buildComparisonPresets(opening, "2027", {
  preview: true, comparisonGroups: { openingCleanup: [], rotations: [] }
});
for (const preset of empty.filter(({ id }) => id === "team-rotation")) {
  assert.deepEqual(preset.playerIds, []);
  assert.equal(preset.recordsUnavailable, false);
}
assert.equal(presetsById({})["team-rotation"].recordsUnavailable, true);
