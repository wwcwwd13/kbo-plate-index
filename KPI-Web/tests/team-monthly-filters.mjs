import assert from "node:assert/strict";
import { monthlyRankingView, monthlyRosterLabel } from "../src/teamMonthlyFilters.js";

const major = Array.from({ length: 5 }, (_, i) => ({
  playerId: `m${i}`, role: "pitcher", rosterLevel: "major", name: "동명이인"
}));
const data = {
  gainers: [...major, { playerId: "f", role: "pitcher", rosterLevel: "futures", name: "동명이인", lastLeague: "major" }],
  losers: [
    { playerId: "b", role: "batter", rosterLevel: "futures" },
    { playerId: "r", role: "batter", rosterLevel: "residual" },
    { playerId: "u", role: "pitcher", rosterLevel: null }
  ]
};
const view = monthlyRankingView(data, "futures", "pitcher");
assert.deepEqual(view.gainers.map((row) => row.playerId), ["f"]);
assert.deepEqual(view.losers, []);
const counts = (options) => Object.fromEntries(options.map(({ value, count }) => [value, count]));
assert.deepEqual(counts(view.roles), { all: 2, batter: 1, pitcher: 1 });
assert.deepEqual(counts(view.levels), { all: 7, major: 5, futures: 1, residual: 0, unknown: 1 });
assert.deepEqual(monthlyRankingView(data, "all", "all").gainers, data.gainers);
assert.deepEqual(monthlyRankingView(data, "unknown", "batter").losers, []);
assert.equal(monthlyRosterLabel(data.losers[2]), "소속 미확인");
assert.equal(monthlyRosterLabel({ rosterLevel: "released" }), "소속 말소");
console.log("Team monthly ranking filters passed");
