import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fa2027Contracts } from "../src/content/fa2027Contracts.js";
import { faApplicants, domesticDeals, awards, contractReports } from "../src/content/stove2027.js";
import { buildMarket, contractOrder, foreignSlots, formOrder, historyBatches, ratedPlayerIds, sortRows } from "../src/stoveLeagueModel.js";
import { valueScore, formatAnnualContract } from "../src/contractMetrics.js";

const salaries = JSON.parse(readFileSync(new URL("../src/content/player-salaries-2026.json", import.meta.url)));
const ratings = new Map([
  ["player:kbo:63248:pitcher", { rating: 62, peakRating: 67 }],
  ["player:kbo:62404:batter", { rating: 87.8 }],
  ["player:kbo:50812:pitcher", { rating: 41.2 }],
  ["player:kbo:64340:batter", { rating: 50.5 }],
  ["player:kbo:56348:pitcher", { rating: 55, peakRating: 60 }]
]);
const { signed, pending, exchanges, foreign } = buildMarket(ratings, salaries);
const all = [...signed, ...pending];
assert.equal(all.length, faApplicants.length + domesticDeals.length);
assert.equal(new Set(all.map(p => p.playerId)).size, all.length);
assert.equal(signed.length, Object.keys(fa2027Contracts).length + domesticDeals.length);
for (const p of all) {
  assert.ok(p.salary > 0 && p.age > 0);
  if (p.annual) {
    assert.equal(p.total / p.years, p.annual);
    assert.equal(p.delta, p.annual - p.salary);
  }
}
for (const id of Object.keys(contractReports)) {
  const match = p => p.kboId === Number(id);
  assert.equal(!!pending.find(match)?.report, !fa2027Contracts[id]);
}
const dated = sortRows(signed, contractOrder, contractOrder);
const dates = dated.map(r => r.date);
assert.deepEqual(dates, [...dates].sort());
const byTotal = sortRows(signed, { key: "total", direction: -1 }, contractOrder);
assert.equal(byTotal.at(-1).total, undefined);
assert.equal(sortRows(signed, { key: "total", direction: 1 }, contractOrder).at(-1).total, undefined);
assert.deepEqual(sortRows([{ final: 31 }, { final: 70 }, { final: null }], formOrder, formOrder)
  .map(p => p.final), [70, 31, null]);

for (const rows of [dated, byTotal]) {
  const gu = rows.find(p => p.kboId === 62404);
  assert.equal(gu.award.player.name, "박시후");
  assert.equal(gu.award.player.to, gu.from);
  assert.equal(gu.award.player.final, 41.2);
  assert.equal(gu.award.cash, 100000);
  assert.ok(!rows.some(p => p.kboId === gu.award.player.kboId));
  assert.equal(gu.annual, 385000);
}
const cashOnly = { ...awards, 62404: { cash: 150000, date: "2026-12-11" } };
const cash = buildMarket(ratings, salaries, fa2027Contracts, cashOnly).signed.find(p => p.kboId === 62404);
assert.ok(!cash.award.player && cash.award.cash === 150000);
assert.equal(signed.find(p => p.kboId === 63248).newValue, 2);
assert.equal(signed.find(p => p.kboId === 62864).newValue, null);
assert.equal(exchanges[0].players.find(p => p.name === "임지열").final, 50.5);

assert.equal(new Set(foreign.map(t => t.team)).size, 10);
for (const { players, count } of foreign) {
  const active = players.filter(p => p.status !== "결별");
  assert.equal(count, active.length);
  const { slots, departed } = foreignSlots(players);
  assert.equal(slots.length, 4);
  assert.equal(slots.filter(Boolean).length, count);
  assert.deepEqual(slots.slice(0, 3).filter(Boolean), active.filter(p => !p.aq));
  assert.equal(slots[3], active.find(p => p.aq));
  assert.deepEqual(departed, players.filter(p => p.status === "결별"));
  assert.ok(active.filter(p => !p.aq).length <= 3);
  assert.ok(active.filter(p => p.aq).length <= 1);
  assert.equal(new Set(players.map(p => p.name)).size, players.length);
  for (const p of players) {
    if (p.playerId) assert.equal(salaries[p.playerId]?.currency, "USD", p.name);
    if (p.status === "결별") assert.equal(p.annual, null);
    else assert.ok(p.total > 0 && p.years >= 1);
  }
}
const international = foreign.flatMap(g => g.players);
for (const name of ["스기모토", "타케다", "사토시", "유토"]) {
  assert.ok(international.some(p => p.name === name && p.aq && p.status === "결별"));
}
assert.equal(international.find(p => p.name === "유토").peak, 60);
assert.equal(international.find(p => p.name === "아빌라").annual, 155);
const batches = historyBatches(ratings);
assert.ok(batches.every(batch => batch.length <= 10));
assert.equal(batches.flat().length, ratedPlayerIds.length - 2);
assert.equal(formatAnnualContract(250000 / 3), "8.3억");
assert.equal(valueScore(62, 120000 / 2), "+2.0");
assert.equal(valueScore(undefined, 60000), "—");
assert.equal(valueScore(62, undefined), "—");

const outgoingAQ = { aq: true, status: "결별" };
const regular = { status: "영입" };
assert.deepEqual(foreignSlots([outgoingAQ, regular]), {
  slots: [regular, undefined, undefined, undefined], departed: [outgoingAQ]
});
