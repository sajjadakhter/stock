"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Fragment } from "react";

const number = (value) => value == null
  ? "--"
  : new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);

export default function PositionsPage() {
  const [reportState, setReportState] = useState(null);
  const [statements, setStatements] = useState([]);
  const [statementId, setStatementId] = useState("all");
  const [detailState, setDetailState] = useState(null);

  useEffect(() => {
    let active = true;
    const query = statementId === "all" ? "" : `?statementId=${encodeURIComponent(statementId)}`;
    fetch(`/api/positions/pnl${query}`, { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not load position P&L.");
        if (active) {
          setReportState({ statementId, report: data });
          setStatements(data.statements);
        }
      })
      .catch((loadError) => { if (active) setReportState({ statementId, error: loadError.message }); });
    return () => { active = false; };
  }, [statementId]);

  const currentReportState = reportState?.statementId === statementId ? reportState : null;
  const report = currentReportState?.report || null;
  const error = currentReportState?.error || "";
  const exportQuery = statementId === "all" ? "" : `?statementId=${encodeURIComponent(statementId)}`;
  const detailKey = (kind, value) => `${statementId}:${kind}:${value}`;

  async function loadDetails(kind, value) {
    const key = detailKey(kind, value);
    if (detailState?.key === key && !detailState.loading) {
      setDetailState(null);
      return;
    }

    setDetailState({ key, loading: true });
    const params = new URLSearchParams();
    if (statementId !== "all") params.set("statementId", statementId);
    params.set(kind === "position" ? "symbol" : "excludedType", value);
    try {
      const response = await fetch(`/api/positions/pnl/details?${params}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load calculation details.");
      setDetailState({ key, data });
    } catch (loadError) {
      setDetailState({ key, error: loadError.message });
    }
  }

  return (
    <main className="ledger-page">
      <header className="topbar">
        <Link className="brand" href="/"><span className="brand-mark">S</span><span>Statement Desk</span></Link>
        <div className="topbar-meta"><Link className="topbar-link" href="/transactions">Transaction ledger</Link><span className="divider" /><Link className="topbar-link" href="/">Statements</Link></div>
      </header>
      <section className="ledger-intro pnl-intro">
        <p className="eyebrow">Observed transactions / FIFO</p>
        <h1>Position P&amp;L estimate.</h1>
        <p className="lede">BUY and SELL cash amounts are matched against recorded lots in FIFO order. Other transaction types are excluded and totaled below so their effect is visible.</p>
      </section>
      <section className="pnl-scope">
        <label htmlFor="pnl-statement">Calculate using</label>
        <select id="pnl-statement" value={statementId} onChange={(event) => setStatementId(event.target.value)}>
          <option value="all">All statements combined</option>
          {statements.map((statement) => (
            <option key={statement.id} value={String(statement.id)}>
              {statement.file_name} · {statement.statement_period || "period not detected"} · {statement.status}
            </option>
          ))}
        </select>
        <span>{statementId === "all" ? "Transactions are de-duplicated across statements." : "Only transactions from this statement are included."}</span>
        {report && <a className="export-action" href={`/api/positions/pnl/export${exportQuery}`} download>Export Excel</a>}
      </section>
      {error && <p className="pnl-error" role="alert">{error}</p>}
      {!report && !error && <p className="pnl-loading">Loading FIFO calculation...</p>}
      {report && <>
        <section className="pnl-notice">
          <strong>Use as an estimate, not a complete profit figure.</strong>
          <span>Opening positions before the imported history are unknown. Sells without a recorded buy lot have unknown cost basis. BUY debits and SELL credits are used as FIFO cost and proceeds; charges embedded in those amounts remain included, while separate adjustments and fees are excluded and summarized below. Amounts are shown in statement currency units, without FX conversion.</span>
          <span>{report.snapshot?.hasInventorySnapshot
            ? `Holdings snapshot: ${report.snapshot.fileName} · ${report.snapshot.statementPeriod || "period not detected"}`
            : report.scope.kind === "statement"
              ? "The selected statement has no holdings snapshot; market value and unrealized P&L cannot be calculated."
              : "No finalized holdings snapshot is available; unrealized P&L cannot be calculated."}</span>
        </section>
        <section className="pnl-summary">
          <Metric label="Realized P&L · matched lots" value={number(report.summary.realizedPnl)} />
          <Metric label="Unrealized P&L · known lots" value={number(report.summary.knownUnrealizedPnl)} />
          <Metric label="Snapshot market value" value={number(report.summary.marketValue)} />
          <Metric label="Excluded net cash outflow" value={number(report.excluded.netCashOutflow)} />
        </section>
        <section className="pnl-footnotes">
          <span>{report.summary.positionCount} symbols analyzed</span>
          <span>{report.summary.unmatchedSalePositionCount} symbols have sells without known FIFO basis ({number(report.summary.unmatchedSaleProceeds)} proceeds)</span>
          {report.summary.unmatchedPositionCount == null
            ? <span>No holdings snapshot available for quantity reconciliation</span>
            : <span>{report.summary.unmatchedPositionCount} symbols do not reconcile to snapshot quantity</span>}
          <span>{report.excluded.count} entries excluded from FIFO</span>
        </section>
        <section className="pnl-section">
          <div className="pnl-section-heading"><div><p className="eyebrow">By symbol</p><h2>Positions</h2></div></div>
          <div className="ledger-scroll">
            <table className="ledger-table pnl-table">
              <thead><tr><th>Symbol</th><th>Current qty</th><th>Market value</th><th>FIFO open qty</th><th>FIFO open cost</th><th>Known-lot unrealized</th><th>Matched realized</th><th>Unmatched sell qty</th><th>Holdings check</th></tr></thead>
              <tbody>{report.positions.map((position) => (
                <Fragment key={position.symbol}>
                  <tr>
                    <td className="ticker-cell">{position.symbol}<button className="pnl-detail-link" onClick={() => loadDetails("position", position.symbol)}>View calculation</button></td>
                    <td>{number(position.currentQuantity)}</td>
                    <td>{number(position.marketValue)}</td>
                    <td>{number(position.openTradeQuantity)}</td>
                    <td>{number(position.fifoOpenCost)}</td>
                    <td>{number(position.knownUnrealizedPnl)}</td>
                    <td>{number(position.realizedPnl)}</td>
                    <td>{number(position.unmatchedSaleQuantity)}</td>
                    <td className={position.quantityMatches ? "pnl-match" : "pnl-gap"}>{position.basisCoverage}</td>
                  </tr>
                  {detailState?.key === detailKey("position", position.symbol) && <tr><td colSpan={9}><DetailPanel detail={detailState} /></td></tr>}
                </Fragment>
              ))}</tbody>
            </table>
            {report.positions.length === 0 && <div className="empty-state">No positions or trades are available.</div>}
          </div>
        </section>
        <section className="pnl-section">
          <div className="pnl-section-heading"><div><p className="eyebrow">Not included in FIFO P&amp;L</p><h2>Adjustments and unclassified cash flows</h2></div></div>
          <p className="pnl-section-copy">These debit and credit totals are shown for scale only; net cash flow is not itself profit or loss. Categories with symbols may include trade adjustments that affect position accuracy.</p>
          <div className="ledger-scroll">
            <table className="ledger-table pnl-table">
              <thead><tr><th>Stored type</th><th>Entries</th><th>Debit total</th><th>Credit total</th><th>Net cash outflow</th></tr></thead>
              <tbody>{report.excluded.byType.map((group) => (
                <Fragment key={group.type}>
                  <tr>
                    <td>{group.type}<button className="pnl-detail-link" onClick={() => loadDetails("excluded", group.type)}>View transactions</button></td>
                    <td>{group.count}</td><td>{number(group.debit)}</td><td>{number(group.credit)}</td><td>{number(group.netCashOutflow)}</td>
                  </tr>
                  {detailState?.key === detailKey("excluded", group.type) && <tr><td colSpan={5}><DetailPanel detail={detailState} /></td></tr>}
                </Fragment>
              ))}</tbody>
              <tfoot><tr><th>Total excluded</th><th>{report.excluded.count}</th><th>{number(report.excluded.debit)}</th><th>{number(report.excluded.credit)}</th><th>{number(report.excluded.netCashOutflow)}</th></tr></tfoot>
            </table>
            {report.excluded.count === 0 && <div className="empty-state">No entries were excluded from FIFO.</div>}
          </div>
        </section>
      </>}
    </main>
  );
}

function Metric({ label, value }) {
  return <div className="pnl-metric"><span>{label}</span><strong>{value}</strong></div>;
}

function DetailValue({ label, value }) {
  return <div className="pnl-detail-value"><span>{label}</span><strong>{value}</strong></div>;
}

function DetailPanel({ detail }) {
  if (detail.loading) return <div className="pnl-detail-panel pnl-loading">Loading transaction details...</div>;
  if (detail.error) return <div className="pnl-detail-panel pnl-error" role="alert">{detail.error}</div>;
  if (detail.data.kind === "position") {
    return <PositionDetails snapshot={detail.data.snapshot} position={detail.data.position} transactions={detail.data.transactions} />;
  }
  return <ExcludedDetails group={detail.data.group} transactions={detail.data.transactions} />;
}

function PositionDetails({ snapshot, position, transactions }) {
  const valuationRate = position.closingRate ?? (
    position.currentQuantity > 0 && position.marketValue != null
      ? position.marketValue / position.currentQuantity
      : null
  );

  return (
    <div className="pnl-detail-panel">
      <p className="pnl-detail-explanation">
        FIFO matches older BUY lots to each SELL. Matched proceeds minus matched buy cost make realized P&amp;L; unmatched sells have no known cost basis and are not included in realized P&amp;L.
      </p>
      <div className="pnl-detail-metrics">
        <DetailValue label="Matched sale proceeds" value={number(position.matchedSaleProceeds)} />
        <DetailValue label="Matched buy cost" value={number(position.matchedSaleCost)} />
        <DetailValue label="Realized · proceeds − cost" value={number(position.realizedPnl)} />
        <DetailValue label="Open FIFO quantity" value={number(position.openTradeQuantity)} />
        <DetailValue label="Open FIFO cost" value={number(position.fifoOpenCost)} />
        <DetailValue label="Unmatched sale proceeds" value={number(position.unmatchedSaleProceeds)} />
      </div>
      <p className="pnl-detail-explanation">
        {snapshot?.hasInventorySnapshot
          ? `Snapshot ${snapshot.fileName} (${snapshot.statementPeriod || "period not detected"}): quantity ${number(position.currentQuantity)}, valuation rate ${number(valuationRate)}, market value ${number(position.marketValue)}. When snapshot quantity covers the open FIFO quantity, known-lot unrealized P&L is open FIFO quantity × valuation rate − open FIFO cost: ${number(position.openTradeQuantity)} × ${number(valuationRate)} − ${number(position.fifoOpenCost)} = ${number(position.knownUnrealizedPnl)}.`
          : "No holdings snapshot is available for this scope, so market value and unrealized P&L cannot be calculated."}
      </p>
      <div className="ledger-scroll pnl-detail-scroll">
        <table className="ledger-table pnl-detail-table">
          <thead><tr><th>Trade date</th><th>Effect date</th><th>Entry</th><th>Type</th><th>Symbol</th><th>Qty</th><th>Unit price</th><th>Debit</th><th>Credit</th><th>Balance</th><th>Reference</th><th>Narration</th><th>FIFO calculation</th></tr></thead>
          <tbody>{transactions.map((transaction) => (
            <tr key={transaction.id}>
              <td>{transaction.date || "--"}</td>
              <td>{transaction.effectDate || "--"}</td>
              <td>{transaction.entryNumber || transaction.id}</td>
              <td>{transaction.type}</td>
              <td>{transaction.symbol}</td>
              <td>{number(transaction.quantity)}</td>
              <td>{number(transaction.unitPrice)}</td>
              <td>{number(transaction.debit)}</td>
              <td>{number(transaction.credit)}</td>
              <td>{number(transaction.balance)}</td>
              <td>{transaction.referenceNumber || "--"}</td>
              <td className="description-cell">{transaction.narration || "--"}</td>
              <td><PositionCalculation transaction={transaction} /></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <p className="pnl-detail-total">Matched realized P&amp;L for {position.symbol}: {number(position.realizedPnl)}</p>
    </div>
  );
}

function PositionCalculation({ transaction }) {
  const cashAmount = transaction.type === "BUY" ? transaction.debit : transaction.credit;
  if (transaction.type === "BUY") {
    return (
      <div className="pnl-calculation">
        <div>Cost per share: {number(cashAmount)} ÷ {number(transaction.quantity)} = {number(transaction.cashPerShare)}.</div>
        {transaction.allocations.length === 0
          ? <div>Not yet consumed by a sale. Open FIFO cost: {number(transaction.remainingQuantity)} × {number(transaction.cashPerShare)} = {number(transaction.remainingCost)}.</div>
          : <>
            <div>FIFO lot allocations from this buy:</div>
            <ul>{transaction.allocations.map((allocation, index) => (
              <li key={`${allocation.sellTransactionId}-${index}`}>
                Sale {allocation.sellEntryNumber || allocation.sellTransactionId} ({allocation.sellDate}): {number(allocation.quantity)} × {number(transaction.cashPerShare)} cost = {number(allocation.cost)}.
              </li>
            ))}</ul>
            <div>Remaining open FIFO cost: {number(transaction.remainingQuantity)} × {number(transaction.cashPerShare)} = {number(transaction.remainingCost)}.</div>
          </>}
      </div>
    );
  }

  return (
    <div className="pnl-calculation">
      <div>Sale proceeds per share: {number(cashAmount)} ÷ {number(transaction.quantity)} = {number(transaction.cashPerShare)}.</div>
      {transaction.allocations.length > 0 && <>
        <div>Matched FIFO buy lots:</div>
        <ul>{transaction.allocations.map((allocation, index) => (
          <li key={`${allocation.buyTransactionId}-${index}`}>
            Buy {allocation.buyEntryNumber || allocation.buyTransactionId} ({allocation.buyDate}): proceeds {number(allocation.quantity)} × {number(transaction.cashPerShare)} = {number(allocation.proceeds)}; cost {number(allocation.cost)}; realized {number(allocation.proceeds)} − {number(allocation.cost)} = {number(allocation.realizedPnl)}.
          </li>
        ))}</ul>
      </>}
      {transaction.unmatchedSaleQuantity > 0 && <div className="pnl-unmatched">
        Unmatched: {number(transaction.unmatchedSaleQuantity)} shares, proceeds {number(transaction.unmatchedSaleProceeds)}. Excluded from realized P&amp;L because no earlier BUY lot is available.
      </div>}
      {transaction.unmatchedSaleQuantity === 0 && <div>Matched realized P&amp;L for this sale: {number(transaction.realizedPnl)}.</div>}
    </div>
  );
}

function ExcludedDetails({ group, transactions }) {
  return (
    <div className="pnl-detail-panel">
      <p className="pnl-detail-explanation"><strong>{group.type}</strong> · {group.count} excluded rows. Each row identifies the reason it is excluded from FIFO. Trades missing required fields are listed under an INCOMPLETE category; unmatched sells are not excluded and are shown in their symbol calculation details.</p>
      <div className="ledger-scroll pnl-detail-scroll">
        <table className="ledger-table pnl-detail-table">
          <thead><tr><th>Trade date</th><th>Effect date</th><th>Entry</th><th>Type</th><th>Symbol</th><th>Qty</th><th>Unit price</th><th>Debit</th><th>Credit</th><th>Balance</th><th>Reference</th><th>Narration</th><th>Why excluded</th></tr></thead>
          <tbody>{transactions.map((transaction) => (
            <tr key={transaction.id}>
              <td>{transaction.date || "--"}</td>
              <td>{transaction.effectDate || "--"}</td>
              <td>{transaction.entryNumber || transaction.id}</td>
              <td>{transaction.type}</td>
              <td>{transaction.symbol || "--"}</td>
              <td>{number(transaction.quantity)}</td>
              <td>{number(transaction.unitPrice)}</td>
              <td>{number(transaction.debit)}</td>
              <td>{number(transaction.credit)}</td>
              <td>{number(transaction.balance)}</td>
              <td>{transaction.referenceNumber || "--"}</td>
              <td className="description-cell">{transaction.narration || "--"}</td>
              <td className="pnl-exclusion-reason">{transaction.reason}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  );
}
