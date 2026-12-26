function amount(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function tradeDate(value) {
  const match = /^(\d{2})-(\d{2})-(\d{2}|\d{4})$/.exec(value || "");
  if (!match) return Number.MAX_SAFE_INTEGER;
  const year = match[3].length === 2 ? 2000 + Number(match[3]) : Number(match[3]);
  return new Date(year, Number(match[2]) - 1, Number(match[1])).getTime();
}

function getPosition(positions, symbol) {
  if (!positions.has(symbol)) {
    positions.set(symbol, {
      symbol,
      lots: [],
      transactions: [],
      buyCount: 0,
      sellCount: 0,
      boughtQuantity: 0,
      soldQuantity: 0,
      matchedSaleQuantity: 0,
      matchedSaleProceeds: 0,
      matchedSaleCost: 0,
      unmatchedSaleQuantity: 0,
      unmatchedSaleProceeds: 0,
    });
  }
  return positions.get(symbol);
}

function addExcluded(excluded, type, transaction, reason, excludedTransactions) {
  const category = type || "OTHER";
  if (!excluded.has(category)) {
    excluded.set(category, { type: category, count: 0, debit: 0, credit: 0 });
  }
  const group = excluded.get(category);
  group.count += 1;
  group.debit += amount(transaction.debit) || 0;
  group.credit += amount(transaction.credit) || 0;
  if (excludedTransactions) {
    excludedTransactions.push({
      id: transaction.id,
      entryNumber: transaction.entry_number,
      date: transaction.transaction_date,
      effectDate: transaction.effect_date,
      narration: transaction.narration,
      type: transaction.transaction_type || "OTHER",
      symbol: transaction.security_symbol,
      quantity: transaction.quantity,
      debit: transaction.debit,
      credit: transaction.credit,
      balance: transaction.balance,
      referenceNumber: transaction.reference_number,
      unitPrice: transaction.unit_price,
      category,
      reason,
    });
  }
}

export function calculatePortfolioPnl(transactions, snapshot, { includeDetails = false } = {}) {
  const positions = new Map();
  const excluded = new Map();
  const excludedTransactions = includeDetails ? [] : null;
  const hasInventorySnapshot = Boolean(snapshot?.items?.length);
  const orderedTransactions = [...transactions].sort((left, right) =>
    tradeDate(left.transaction_date) - tradeDate(right.transaction_date) || left.id - right.id,
  );

  for (const transaction of orderedTransactions) {
    const type = (transaction.transaction_type || "OTHER").toUpperCase();
    if (type !== "BUY" && type !== "SELL") {
      addExcluded(
        excluded,
        type,
        transaction,
        `Transaction type ${type} is not included in FIFO; only BUY and SELL transactions are calculated.`,
        excludedTransactions,
      );
      continue;
    }

    const symbol = transaction.security_symbol?.trim().toUpperCase();
    const quantity = amount(transaction.quantity);
    const cashAmount = amount(type === "BUY" ? transaction.debit : transaction.credit);
    if (!symbol || quantity == null || quantity <= 0 || cashAmount == null) {
      const reasons = [];
      if (!symbol) reasons.push("Missing security symbol.");
      if (quantity == null || quantity <= 0) reasons.push("Missing or invalid positive quantity.");
      if (cashAmount == null) reasons.push(`Missing or invalid ${type === "BUY" ? "debit" : "credit"} amount.`);
      addExcluded(excluded, `INCOMPLETE ${type}`, transaction, reasons.join(" "), excludedTransactions);
      continue;
    }

    const position = getPosition(positions, symbol);
    const perShareCash = cashAmount / quantity;
    const detail = includeDetails ? {
      id: transaction.id,
      entryNumber: transaction.entry_number,
      date: transaction.transaction_date,
      effectDate: transaction.effect_date,
      narration: transaction.narration,
      type,
      symbol,
      quantity,
      debit: transaction.debit,
      credit: transaction.credit,
      balance: transaction.balance,
      referenceNumber: transaction.reference_number,
      unitPrice: transaction.unit_price,
      cashPerShare: perShareCash,
      allocations: [],
      remainingQuantity: type === "BUY" ? quantity : 0,
      remainingCost: type === "BUY" ? quantity * perShareCash : 0,
      unmatchedSaleQuantity: 0,
      unmatchedSaleProceeds: 0,
      realizedPnl: 0,
    } : null;

    if (detail) position.transactions.push(detail);
    if (type === "BUY") {
      position.buyCount += 1;
      position.boughtQuantity += quantity;
      position.lots.push({ quantity, costPerShare: perShareCash, detail });
      continue;
    }

    position.sellCount += 1;
    position.soldQuantity += quantity;
    let remaining = quantity;
    while (remaining > 1e-8 && position.lots.length) {
      const lot = position.lots[0];
      const matchedQuantity = Math.min(remaining, lot.quantity);
      const cost = matchedQuantity * lot.costPerShare;
      const proceeds = matchedQuantity * perShareCash;
      const realizedPnl = proceeds - cost;
      position.matchedSaleQuantity += matchedQuantity;
      position.matchedSaleCost += cost;
      position.matchedSaleProceeds += proceeds;
      if (detail) {
        detail.allocations.push({
          buyTransactionId: lot.detail?.id,
          buyEntryNumber: lot.detail?.entryNumber,
          buyDate: lot.detail?.date,
          quantity: matchedQuantity,
          cost,
          proceeds,
          realizedPnl,
        });
        detail.realizedPnl += realizedPnl;
      }
      if (lot.detail) {
        lot.detail.allocations.push({
          sellTransactionId: detail.id,
          sellEntryNumber: detail.entryNumber,
          sellDate: detail.date,
          quantity: matchedQuantity,
          cost,
          proceeds,
          realizedPnl,
        });
        lot.detail.remainingQuantity -= matchedQuantity;
        lot.detail.remainingCost = lot.detail.remainingQuantity * lot.costPerShare;
      }
      lot.quantity -= matchedQuantity;
      remaining -= matchedQuantity;
      if (lot.quantity <= 1e-8) position.lots.shift();
    }
    if (remaining > 1e-8) {
      position.unmatchedSaleQuantity += remaining;
      position.unmatchedSaleProceeds += remaining * perShareCash;
      if (detail) {
        detail.unmatchedSaleQuantity = remaining;
        detail.unmatchedSaleProceeds = remaining * perShareCash;
      }
    }
  }

  const snapshotItems = new Map((snapshot?.items || []).map((item) => [item.symbol, item]));
  const symbols = new Set([...positions.keys(), ...snapshotItems.keys()]);
  const resultPositions = [...symbols].map((symbol) => {
    const position = positions.get(symbol) || getPosition(positions, symbol);
    const item = snapshotItems.get(symbol);
    const openTradeQuantity = position.lots.reduce((sum, lot) => sum + lot.quantity, 0);
    const fifoOpenCost = position.lots.reduce((sum, lot) => sum + lot.quantity * lot.costPerShare, 0);
    const currentQuantity = hasInventorySnapshot ? amount(item?.quantity) || 0 : null;
    const closingRate = amount(item?.closing_rate);
    const marketValue = item
      ? amount(item.amount) ?? (closingRate == null ? null : currentQuantity * closingRate)
      : hasInventorySnapshot ? 0 : null;
    const valuationRate = closingRate ?? (
      marketValue != null && currentQuantity > 0 ? marketValue / currentQuantity : null
    );
    const quantityVariance = currentQuantity == null ? null : currentQuantity - openTradeQuantity;
    const quantityMatches = quantityVariance != null && Math.abs(quantityVariance) < 1e-6;
    const knownUnrealizedPnl = quantityVariance != null && quantityVariance >= -1e-6
      ? openTradeQuantity <= 1e-6 && currentQuantity <= 1e-6
        ? 0
        : openTradeQuantity > 1e-6 && valuationRate != null
          ? openTradeQuantity * valuationRate - fifoOpenCost
          : null
      : null;

    return {
      symbol,
      buyCount: position.buyCount,
      sellCount: position.sellCount,
      boughtQuantity: position.boughtQuantity,
      soldQuantity: position.soldQuantity,
      openTradeQuantity,
      fifoOpenCost,
      matchedSaleQuantity: position.matchedSaleQuantity,
      matchedSaleProceeds: position.matchedSaleProceeds,
      matchedSaleCost: position.matchedSaleCost,
      realizedPnl: position.matchedSaleProceeds - position.matchedSaleCost,
      unmatchedSaleQuantity: position.unmatchedSaleQuantity,
      unmatchedSaleProceeds: position.unmatchedSaleProceeds,
      currentQuantity,
      closingRate,
      marketValue,
      quantityVariance,
      quantityMatches,
      unpricedCurrentQuantity: quantityVariance != null && quantityVariance > 1e-6 ? quantityVariance : 0,
      knownUnrealizedPnl,
      basisCoverage: quantityMatches ? "Matched to statement holdings" : currentQuantity == null ? "No holdings snapshot available" : "Holdings do not match trade history",
      ...(includeDetails ? { transactions: position.transactions } : {}),
    };
  }).sort((left, right) => (right.marketValue || 0) - (left.marketValue || 0) || left.symbol.localeCompare(right.symbol));

  const excludedByType = [...excluded.values()]
    .map((group) => ({ ...group, netCashOutflow: group.debit - group.credit }))
    .sort((left, right) => right.count - left.count);
  const excludedSummary = excludedByType.reduce((summary, group) => ({
    count: summary.count + group.count,
    debit: summary.debit + group.debit,
    credit: summary.credit + group.credit,
    netCashOutflow: summary.netCashOutflow + group.netCashOutflow,
  }), { count: 0, debit: 0, credit: 0, netCashOutflow: 0 });

  return {
    snapshot: snapshot ? {
      fileName: snapshot.file_name,
      statementPeriod: snapshot.statement_period,
      itemCount: snapshot.items.length,
      hasInventorySnapshot,
    } : null,
    summary: {
      positionCount: resultPositions.length,
      realizedPnl: resultPositions.reduce((sum, position) => sum + position.realizedPnl, 0),
      knownUnrealizedPnl: hasInventorySnapshot ? resultPositions.reduce((sum, position) => sum + (position.knownUnrealizedPnl ?? 0), 0) : null,
      marketValue: hasInventorySnapshot ? resultPositions.reduce((sum, position) => sum + (position.marketValue ?? 0), 0) : null,
      unmatchedSalePositionCount: resultPositions.filter((position) => position.unmatchedSaleQuantity > 1e-6).length,
      unmatchedSaleProceeds: resultPositions.reduce((sum, position) => sum + position.unmatchedSaleProceeds, 0),
      unmatchedPositionCount: hasInventorySnapshot ? resultPositions.filter((position) => !position.quantityMatches).length : null,
    },
    excluded: {
      ...excludedSummary,
      byType: excludedByType,
      ...(includeDetails ? { transactions: excludedTransactions } : {}),
    },
    positions: resultPositions,
  };
}
