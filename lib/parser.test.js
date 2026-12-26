import assert from "node:assert/strict";
import test from "node:test";
import { parseDocxText } from "./parser.js";

test("parses DOCX statement metadata, balances, and trade details", () => {
  const parsed = parseDocxText(`Account Statement
From : Sep 15, 2023
To : Dec 15, 2026
Date
Description
Debit
Credit
Balance
Sep 15,2023
Opening Balance
0.00
0.00
0.00
Sep 28,2023
T+2 Buy OGDC 500 @ 96.8588 Commission Charges 72.50
48,429.40
0.00
91,951.58
Oct 02,2023
T+2 Diff. WTL 30000 @ 0.016100 Commission Charges 900.00
0.00
483.00
92,434.58
Dec 15,2026
Net Balance
91,442,100.00
91,449,200.00
7,101.75`);

  assert.equal(parsed.statementPeriod, "15-09-2023 to 15-12-2026");
  assert.equal(parsed.openingBalance, 0);
  assert.equal(parsed.closingBalance, 7101.75);
  assert.equal(parsed.transactions.length, 2);
  assert.deepEqual(
    {
      date: parsed.transactions[0].transactionDate,
      type: parsed.transactions[0].transactionType,
      symbol: parsed.transactions[0].securitySymbol,
      quantity: parsed.transactions[0].quantity,
      unitPrice: parsed.transactions[0].unitPrice,
      debit: parsed.transactions[0].debit,
    },
    { date: "28-09-2023", type: "BUY", symbol: "OGDC", quantity: 500, unitPrice: 96.8588, debit: 48429.4 },
  );
  assert.equal(parsed.transactions[1].transactionType, "DIFFERENCE");
  assert.equal(parsed.transactions[1].unitPrice, 0.0161);
});
