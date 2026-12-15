import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { foreignTeams, transactions } from "../src/content/stove2027.js";
import { valueScore, formatAnnualContract } from "../src/contractMetrics.js";

const salaries = JSON.parse(readFileSync(new URL("../src/content/player-salaries-2026.json", import.meta.url)));
for (const group of Object.values(transactions).flat()) {
  for (const { playerId, contract } of group.players) {
    assert.equal(salaries[playerId]?.currency, "KRW", playerId);
    if (contract) {
      assert.ok(contract.years > 0 && Number.isInteger(contract.years));
      assert.ok(contract.contractTotal > 0);
    }
  }
}
assert.equal(new Set(foreignTeams.map(t => t.team)).size, 10);
for (const { signed = [], renewed = [], aq, out = [] } of foreignTeams) {
  const regular = [...signed, ...renewed];
  assert.ok(regular.length <= 3);
  const names = [...regular, ...(aq ? [aq] : [])].map(([name]) => name);
  assert.equal(new Set([...names, ...out]).size, names.length + out.length);
}
assert.equal(formatAnnualContract(250000 / 3), "8.3억");
assert.equal(valueScore(62, 120000 / 2), "+2.0");
assert.equal(valueScore(undefined, 60000), "—");
