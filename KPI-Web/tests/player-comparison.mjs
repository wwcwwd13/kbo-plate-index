import assert from "node:assert/strict";
import { comparisonName, comparisonRoster, comparisonTimeline, comparisonTooltipRows, queueComparisonHistories } from "../src/playerComparisonData.js";
import { teamKey } from "../src/otherStats.js";
import { comparisonChoiceUrl, comparisonSlots, readComparisonChoice } from "../src/comparisonSelection.js";
import { seasonSwitchUrl } from "../src/season.js";

const baseUrl = "https://example.test/compare/?season=2026&player_id=one#graph";
const presetUrl = comparisonChoiceUrl(baseUrl, { presetId: "selections", players: [] });
const nextSeason = new URL(seasonSwitchUrl(presetUrl, "2027"));
assert.equal(nextSeason.searchParams.get("season"), "2027");
assert.deepEqual(readComparisonChoice(nextSeason.search), { presetId: "selections", players: [] });
assert.equal(nextSeason.searchParams.has("player_id"), false);
const customPlayers = comparisonSlots(["n", "n", "p"]);
const customUrl = new URL(comparisonChoiceUrl(presetUrl, { presetId: null, players: customPlayers }));
assert.deepEqual(readComparisonChoice(customUrl.search), { presetId: null, players: customPlayers });
assert.equal(customUrl.searchParams.has("preset"), false);
assert.equal(customUrl.hash, "#graph");
assert.equal(comparisonSlots(Array.from({ length: 14 }, (_, i) => "p" + i)).length, 10);

const rotationUrl = comparisonChoiceUrl(baseUrl, { presetId: "team-rotation", team: "두산", players: [] });
const nextRotation = new URL(seasonSwitchUrl(rotationUrl, "2027"));
assert.deepEqual(readComparisonChoice(nextRotation.search), { presetId: "team-rotation", team: "두산", players: [] });
assert.equal(readComparisonChoice("?preset=team-rotation").team, "삼성");
assert.equal(new URL(comparisonChoiceUrl(rotationUrl, { presetId: null, players: customPlayers })).searchParams.has("team"), false);
assert.equal(new URL(comparisonChoiceUrl(rotationUrl, { presetId: "opening-cleanup", players: [] })).searchParams.has("team"), false);
const rookieUrl = new URL(comparisonChoiceUrl(baseUrl, { presetId: "team-draft-2025", team: "키움", players: [] }));
assert.deepEqual(readComparisonChoice(rookieUrl.search), { presetId: "team-draft-2025", team: "키움", players: [] });

const requests = new Map();
const groups = [];
const singles = [];
const loadOne = async (id) => { singles.push(id); return { playerId: id, points: [] }; };
const loadGroup = async (ids) => {
  groups.push(ids);
  return { histories: ids.filter((id) => id !== "unavailable").reverse().map((playerId) => ({ playerId, points: [] })) };
};
queueComparisonHistories(requests, ["a", "b", "unavailable"], loadOne, loadGroup);
const unavailable = assert.rejects(requests.get("unavailable"));
const pendingB = requests.get("b");
queueComparisonHistories(requests, ["b", "c", "c"], loadOne, loadGroup);
assert.equal(requests.get("b"), pendingB);
assert.deepEqual(groups, [["a", "b", "unavailable"]]);
assert.deepEqual(singles, ["c"]);
assert.equal((await requests.get("a")).playerId, "a");
await unavailable;
queueComparisonHistories(requests, ["unrated", "c", "d"], loadOne, async () => ({
  histories: [{ playerId: "d", points: [] }], missingPlayerIds: ["unrated"]
}));
assert.deepEqual(await requests.get("unrated"), { playerId: "unrated", initialRating: null, points: [] });
requests.delete("unavailable");
queueComparisonHistories(requests, ["a", "unavailable"], loadOne, loadGroup);
assert.equal((await requests.get("unavailable")).playerId, "unavailable");

const rosterEntry = (id) => ({ playerId: `player:kbo:${id}:pitcher`, name: "이승현", rating: 53 });
const one = rosterEntry("60146");
const two = rosterEntry("51454");
const roster = comparisonRoster([
  { teams: [{ team: "ss", pitchers: [one, two] }] },
  { teams: [{ team: "삼성", pitchers: [one] }] }
], teamKey);
assert.deepEqual(roster.map((p) => p.detail), ["삼성 · 투수 · KBO 60146", "삼성 · 투수 · KBO 51454"]);
assert.equal(comparisonName(roster[0], [roster[0]]), "이승현");
assert.deepEqual(roster.map((p) => comparisonName(p, roster)), ["이승현 (60146)", "이승현 (51454)"]);
assert.equal(comparisonName(roster[0], [roster[0], { ...roster[1], team: "LG" }]), "이승현 (삼성)");
assert.equal(comparisonName(roster[0], [roster[0], { ...roster[1], role: "타자" }]), "이승현 (투수)");
const unassigned = comparisonRoster([{ teams: [{ pitchers: [one] }] }], teamKey);
assert.equal(unassigned[0].detail, "소속 미상 · 투수");
const released = comparisonRoster([{ league: "소속 말소", teams: [{ team: "ss", pitchers: [one] }] }], teamKey);
assert.equal(released[0].detail, "삼성 (소속 말소) · 투수");

const early = { playerId: "a", points: [{ date: "2026-09-01", rating: 52 }, { date: "2026-09-03", rating: 48 }] };
const late = { playerId: "b", points: [{ date: "2026-09-04", rating: 49 }] };
const opening = comparisonTimeline([{ ...early, initialRating: 51 }]);
assert.deepEqual(opening.dates.slice(0, 2), ["2026-08-31", "2026-09-01"]);
assert.deepEqual(opening.series[0].values.slice(0, 2), [{ value: 51, observed: null }, { value: 52, observed: "2026-09-01" }]);
const preview = { playerId: "c", initialRating: 51.1, points: [] };
const { dates, series } = comparisonTimeline([early, late, preview]);
assert.deepEqual(dates, ["2026-09-01", "2026-09-02", "2026-09-03", "2026-09-04"]);
assert.deepEqual(series.map((p) => p.values.map((v) => v.value)), [[52, 52, 48, 48], [null, null, null, 49]]);
assert.equal(series[0].values[1].observed, "2026-09-01");
assert.equal(series[0].values[3].observed, "2026-09-03");
assert.deepEqual(comparisonTimeline([preview]), { dates: [], series: [] });
const offseasonTrade = comparisonTimeline([early, late], "2026-11-20");
assert.equal(offseasonTrade.dates.at(-1), "2026-11-20");
assert.deepEqual(offseasonTrade.series.map((p) => p.values[3].value), [48, 49]);
assert.ok(offseasonTrade.series.every((p) => p.values.slice(4).every(({ value }) => value === null)));
const releasedTimeline = comparisonTimeline([
  { ...early, chartName: "A", released: true, releaseDate: "2026-09-02", contractType: "아시아쿼터" }, late
]);
assert.deepEqual(releasedTimeline.series[0].values.map(({ value }) => value), [52, 52, null, null]);
assert.equal(comparisonTooltipRows(releasedTimeline, "2026-09-02")[0].label, "A");
const clubs = comparisonTimeline([
  { ...early, chartName: "A", team: "LG", context: "1라운드" },
  { ...late, chartName: "B", team: "KIA" }
]);
assert.deepEqual(comparisonTooltipRows(clubs, "2026-09-04").map(row => row.label), ["B · KIA", "A · LG"]);
clubs.series[1].team = "LG";
assert.deepEqual(comparisonTooltipRows(clubs, "2026-09-04").map(row => row.label), ["B", "A"]);
assert.deepEqual(comparisonTooltipRows(releasedTimeline, "2026-09-03"), []);
assert.deepEqual(comparisonTimeline([{ ...early, released: true, releaseDate: "2026-09-05" }]).dates.at(-1), "2026-09-05");
const ten = comparisonTimeline(Array.from({ length: 10 }, (_, index) => ({
  chartName: `선수${index + 1}`, slot: index,
  points: [{ date: `2026-09-${String(index + 1).padStart(2, "0")}`, rating: 40 + index }]
})));
const tooltip = comparisonTooltipRows(ten, "2026-09-06");
assert.deepEqual(tooltip.map((row) => row.rating), [45, 44, 43, 42, 41, 40]);
assert.deepEqual(tooltip[0], { label: "선수6", slot: 5, rating: 45 });
assert.deepEqual(tooltip[5], { label: "선수1", slot: 0, rating: 40 });
assert.deepEqual(comparisonTooltipRows(ten, "2026-08-31"), []);
console.log("Player comparison checks passed.");
