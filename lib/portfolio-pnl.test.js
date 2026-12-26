import assert from "node:assert/strict";
import test from "node:test";
import { calculatePortfolioPnl } from "./portfolio-pnl.js";

test("matches sales against FIFO lots and reconciles known unrealized P&L", () => {
  const report = calculatePortfolioPnl([
    { id: 3, transaction_date: "10-01-24", transaction_type: "SELL", security_symbol: "ABC", quantity: 12, credit: 180 },
    { id: 2, transaction_date: "02-01-24", transaction_type: "BUY", security_symbol: "ABC", quantity: 10, debit: 150 },
    { id: 1, transaction_date: "01-01-24", transaction_type: "BUY", security_symbol: "ABC", quantity: 10, debit: 100 },
  ], {
    file_name: "statement.pdf",
    statement_period: "2024",
    items: [{ symbol: "ABC", quantity: 8, closing_rate: 20, amount: 160 }],
  }, { includeDetails: true });

  assert.equal(report.positions[0].matchedSaleCost, 130);
  assert.equal(report.positions[0].matchedSaleProceeds, 180);
  assert.equal(report.positions[0].realizedPnl, 50);
  assert.equal(report.positions[0].fifoOpenCost, 120);
  assert.equal(report.positions[0].knownUnrealizedPnl, 40);
  assert.equal(report.positions[0].quantityMatches, true);
  const [firstBuy, secondBuy, sale] = report.positions[0].transactions;
  assert.equal(firstBuy.remainingQuantity, 0);
  assert.equal(firstBuy.allocations[0].sellTransactionId, 3);
  assert.equal(secondBuy.remainingQuantity, 8);
  assert.equal(sale.allocations[0].buyTransactionId, 1);
  assert.equal(sale.allocations[0].realizedPnl + sale.allocations[1].realizedPnl, 50);
});

test("keeps unmatched sells and non-trade cash out of FIFO P&L", () => {
  const report = calculatePortfolioPnl([
    { id: 1, transaction_date: "01-01-24", transaction_type: "SELL", security_symbol: "ABC", quantity: 5, credit: 60 },
    { id: 2, transaction_date: "02-01-24", transaction_type: "DIFFERENCE", security_symbol: "ABC", quantity: 2, debit: 10 },
  ], {
    file_name: "statement.pdf",
    statement_period: "2024",
    items: [{ symbol: "ABC", quantity: 7, closing_rate: 10, amount: 70 }],
  }, { includeDetails: true });

  assert.equal(report.positions[0].realizedPnl, 0);
  assert.equal(report.positions[0].unmatchedSaleQuantity, 5);
  assert.equal(report.positions[0].unmatchedSaleProceeds, 60);
  assert.equal(report.excluded.count, 1);
  assert.equal(report.excluded.netCashOutflow, 10);
  assert.equal(report.positions[0].knownUnrealizedPnl, null);
  assert.equal(report.excluded.transactions[0].category, "DIFFERENCE");
  assert.match(report.excluded.transactions[0].reason, /only BUY and SELL/);
});

test("explains all data-quality reasons for incomplete trades", () => {
  const report = calculatePortfolioPnl([
    { id: 1, transaction_date: "01-01-24", transaction_type: "BUY", quantity: 0, debit: null },
  ], null, { includeDetails: true });

  assert.equal(report.excluded.transactions[0].category, "INCOMPLETE BUY");
  assert.match(report.excluded.transactions[0].reason, /Missing security symbol/);
  assert.match(report.excluded.transactions[0].reason, /invalid positive quantity/);
  assert.match(report.excluded.transactions[0].reason, /invalid debit amount/);
});

test("does not report market value or unrealized P&L without a holdings snapshot", () => {
  const report = calculatePortfolioPnl([
    { id: 1, transaction_date: "01-01-24", transaction_type: "BUY", security_symbol: "ABC", quantity: 5, debit: 50 },
  ], {
    file_name: "statement.docx",
    statement_period: "2024",
    items: [],
  });

  assert.equal(report.positions[0].currentQuantity, null);
  assert.equal(report.positions[0].marketValue, null);
  assert.equal(report.positions[0].knownUnrealizedPnl, null);
  assert.equal(report.summary.marketValue, null);
  assert.equal(report.summary.knownUnrealizedPnl, null);
  assert.equal(report.summary.unmatchedPositionCount, null);
  assert.equal(report.snapshot.hasInventorySnapshot, false);
});
