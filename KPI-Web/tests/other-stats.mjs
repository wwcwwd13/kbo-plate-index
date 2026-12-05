import assert from "node:assert/strict";
import { buildOtherStats, buildSalaryValueRankings, rankTeamsByMetric } from "../src/otherStats.js";

const ratings = { meta: { asOf: "2026-09-25", modelVersion: "test-model" }, sections: [{ league: "1군", teams: [{
  team: "kt",
  averages: { average18: 66, batter: 70, pitcher: 62 },
  batters: [
    { playerId: "b1", name: "가", rating: 71, contractType: "자유선발" },
    { playerId: "b2", name: "나", rating: 75, contractType: "아시아쿼터" }
  ],
  pitchers: [{ playerId: "p1", name: "다", rating: 80, contractType: "아시아쿼터" }]
}] }] };
const latestDiff = { meta: { date: "2026-09-25", modelVersion: "test-model" }, sections: [{
  teams: [{ batters: [{ playerId: "b1", ratingDelta: 2 }], pitchers: [{ playerId: "p1", ratingDelta: 0 }] }]
}] };
const result = buildOtherStats(ratings, { teams: [{ rank: 1, team: "KT" }] }, latestDiff);
assert.equal(result.teams[0].leagueRank, 1);
assert.equal(result.teams[0].teamStrength, 66);
assert.deepEqual(result.batters.map((player) => player.name), ["나", "가"]);
assert.deepEqual(result.foreignBatters.map((player) => player.name), ["가"]);
assert.deepEqual(result.asiaQuota.map(({ name, role }) => [name, role]), [["다", "pitcher"], ["나", "batter"]]);
assert.equal(result.asiaQuota[0].team, "KT");
assert.equal(result.pitchers[0].team, "KT");
assert.equal(result.pitchers[0].latestDateDelta, 0);
assert.equal(result.batters.find((player) => player.playerId === "b1").latestDateDelta, 2);
assert.equal(result.batters.find((player) => player.playerId === "b2").latestDateDelta, null);
assert.equal(buildOtherStats(ratings, null, { ...latestDiff, meta: { date: "2026-09-24", modelVersion: "test-model" } }).pitchers[0].latestDateDelta, null);
assert.equal(rankTeamsByMetric([{ team: "KT", teamStrength: 66 }, { team: "LG", teamStrength: 70 }], "teamStrength").get("LG"), 1);

const salaryValue = buildSalaryValueRankings([
  { playerId: "equal", rating: 50 }, { playerId: "below", rating: 49.99 },
  { playerId: "low-cost", rating: 57 }, { playerId: "high-cost", rating: 70 },
  { playerId: "dollar", rating: 75 }, { playerId: "yen", rating: 53 }, { playerId: "unverified", rating: 90 },
  { playerId: "invalid-salary", rating: 65 }, { playerId: "unrated", rating: null },
  { playerId: "missing-exchange-rate", rating: 65 }
], {
  equal: { amount: 30_000_000, currency: "KRW" },
  below: { amount: 30_000_000, currency: "KRW" },
  "low-cost": { amount: 50_000_000, currency: "KRW" },
  "high-cost": { amount: 1_000_000_000, currency: "KRW" },
  dollar: { amount: 200_000, currency: "USD" },
  yen: { amount: 20_000_000, currency: "JPY" },
  "invalid-salary": { amount: 0, currency: "KRW" },
  unrated: { amount: 30_000_000, currency: "KRW" },
  "missing-exchange-rate": { amount: 50_000, currency: "USD" }
}, {
  dollar: { krwPerUnit: 1250 },
  yen: { krwPerUnit: 10 }
});
assert.equal(salaryValue.eligible, 8);
assert.deepEqual(salaryValue.ranked.map(({ playerId, salaryKrw, value }) => [playerId, salaryKrw, value]), [
  ["low-cost", 50_000_000, 14], ["dollar", 250_000_000, 10],
  ["high-cost", 1_000_000_000, 2], ["yen", 200_000_000, 1.5], ["equal", 30_000_000, 0]
]);
assert.equal(result.salaryValue, null);
const belowBaseline = buildSalaryValueRankings([
  { playerId: "equal", rating: 50 },
  { playerId: "low", rating: 49.999 },
  { playerId: "high-salary", rating: 47 },
  { playerId: "below-no-salary", rating: 45 },
  { playerId: "above", rating: 50.001 }
], {
  equal: { amount: 20_000_000, currency: "KRW" },
  low: { amount: 20_000_000, currency: "KRW" },
  "high-salary": { amount: 100_000, currency: "USD" },
  above: { amount: 200_000_000, currency: "KRW" }
}, { "high-salary": { krwPerUnit: 1450 } }, { bySalary: true });
assert.equal(belowBaseline.eligible, 4);
assert.deepEqual(belowBaseline.ranked.map(({ playerId, salaryKrw }) => [playerId, salaryKrw]), [
  ["high-salary", 145_000_000], ["equal", 20_000_000], ["low", 20_000_000]
]);
const extendedSalary = buildSalaryValueRankings([{ playerId: "extension", rating: 64.5 }], {
  extension: { amount: 50_000, currency: "USD", extensions: [{ amount: 50_000, krwPerUnit: 1500 }] }
}, { extension: { krwPerUnit: 1400 } }).ranked[0];
assert.equal(extendedSalary.salaryKrw, 145_000_000);
assert.equal(extendedSalary.value, 10);
console.log("Other stats transformation passed");
