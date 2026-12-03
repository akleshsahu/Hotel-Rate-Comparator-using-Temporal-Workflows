import React, { useState } from 'react';
import { HotelSearchSuccessResponse, SearchFormData, SupplierAttemptSummary } from '../types';

interface SearchResultProps {
  result: HotelSearchSuccessResponse;
  query: SearchFormData | null;
}

function formatPrice(price: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(price);
}

function calculateNights(query: SearchFormData | null): number | null {
  if (!query?.checkInDate || !query?.checkOutDate) return null;
  const start = Date.parse(query.checkInDate);
  const end = Date.parse(query.checkOutDate);
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return null;
  return Math.round((end - start) / (1000 * 60 * 60 * 24));
}

const STATUS_LABELS: Record<SupplierAttemptSummary['status'], string> = {
  success: 'Responded',
  empty: 'No offers',
  failed: 'Failed',
  timed_out: 'Cancelled (>5s timeout)',
};

const TEMPORAL_UI_BASE = 'http://localhost:8233/namespaces/default/workflows';

export const SearchResult: React.FC<SearchResultProps> = ({ result, query }) => {
  const { bestRate, allOffers, supplierResults, workflowId } = result;
  const [showAllOffers, setShowAllOffers] = useState(true);
  const [copied, setCopied] = useState(false);

  const nights = calculateNights(query);
  const perNight = nights && nights > 0 ? bestRate.price / nights : null;
  const secondBestPrice = allOffers.length > 1 ? allOffers[1].price : null;
  const savings = secondBestPrice !== null ? secondBestPrice - bestRate.price : 0;

  const handleCopyWorkflowId = async () => {
    try {
      await navigator.clipboard.writeText(workflowId);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <section className="result-card" aria-live="polite">
      <div className="result-top-bar">
        <div className="result-badges">
          <span className="result-badge">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="20 6 9 17 4 12" />
            </svg>
            Best Rate Found
          </span>
          {savings > 0 && (
            <span className="savings-badge">
              Save {formatPrice(savings)} vs next lowest
            </span>
          )}
          {savings === 0 && allOffers.length > 1 && (
            <span className="tie-badge">Matched lowest · Deterministic pick</span>
          )}
        </div>
        {query && (
          <span className="trip-summary-pill">
            {query.city}
            {nights ? ` · ${nights} ${nights === 1 ? 'night' : 'nights'}` : ''}
          </span>
        )}
      </div>

      <div className="best-rate-header">
        <div className="hotel-info">
          <h2 className="hotel-name">{bestRate.name}</h2>
          <div className="hotel-meta">
            <span
              className={`supplier-tag ${
                bestRate.supplier === 'Supplier A' ? 'tag-a' : 'tag-b'
              }`}
            >
              {bestRate.supplier}
            </span>
            <span className="meta-separator">&middot;</span>
            <span className="hotel-id-text">
              ID <code>{bestRate.hotelId}</code>
            </span>
          </div>
        </div>

        <div className="price-block">
          <div className="best-price">{formatPrice(bestRate.price)}</div>
          <div className="price-sub">
            {perNight !== null
              ? `${formatPrice(perNight)} / night · total stay`
              : 'Total stay price'}
          </div>
        </div>
      </div>

      <div className="supplier-telemetry-grid">
        {supplierResults.map((s) => (
          <div key={s.supplier} className={`telemetry-card status-${s.status}`}>
            <div className="telemetry-top">
              <span className="telemetry-name">
                <span
                  className={`supplier-dot ${s.supplier === 'Supplier A' ? 'dot-a' : 'dot-b'}`}
                  aria-hidden="true"
                />
                {s.supplier}
              </span>
              <span className={`telemetry-status-badge badge-${s.status}`}>
                {STATUS_LABELS[s.status]}
              </span>
            </div>
            <p className="telemetry-detail">
              {s.status === 'success'
                ? `${s.hotelCount} ${s.hotelCount === 1 ? 'offer' : 'offers'} returned within 5s window`
                : s.error || 'Returned an empty hotel list'}
            </p>
          </div>
        ))}
      </div>

      {allOffers.length > 1 && (
        <div className="offers-section">
          <button
            type="button"
            className="offers-toggle"
            onClick={() => setShowAllOffers((prev) => !prev)}
            aria-expanded={showAllOffers}
          >
            <span>Compare all {allOffers.length} returned offers</span>
            <svg
              className={`chevron-icon${showAllOffers ? ' open' : ''}`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>

          {showAllOffers && (
            <div className="offers-table-wrap">
              <table className="offers-table">
                <thead>
                  <tr>
                    <th>Hotel</th>
                    <th>Supplier</th>
                    <th className="align-right">Total Price</th>
                  </tr>
                </thead>
                <tbody>
                  {allOffers.map((offer, idx) => {
                    const diff = offer.price - bestRate.price;
                    return (
                      <tr
                        key={`${offer.supplier}-${offer.hotelId}-${idx}`}
                        className={idx === 0 ? 'winner-row' : undefined}
                      >
                        <td>
                          <div className="offer-hotel-cell">
                            <span>{offer.name}</span>
                            {idx === 0 && <span className="lowest-pill">Lowest</span>}
                          </div>
                        </td>
                        <td>
                          <span
                            className={`supplier-tag small ${
                              offer.supplier === 'Supplier A' ? 'tag-a' : 'tag-b'
                            }`}
                          >
                            {offer.supplier}
                          </span>
                        </td>
                        <td className="align-right price-cell">
                          <span>{formatPrice(offer.price)}</span>
                          {idx > 0 && diff > 0 && (
                            <span className="price-diff">+{formatPrice(diff)}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <div className="workflow-footer">
        <div className="workflow-id-group">
          <span className="workflow-label">Temporal Workflow</span>
          <code className="workflow-code">{workflowId}</code>
        </div>
        <div className="workflow-footer-actions">
          <button type="button" className="workflow-action-btn" onClick={handleCopyWorkflowId}>
            {copied ? 'Copied!' : 'Copy ID'}
          </button>
          <a
            href={`${TEMPORAL_UI_BASE}/${encodeURIComponent(workflowId)}`}
            target="_blank"
            rel="noreferrer"
            className="workflow-action-link"
          >
            Inspect in Temporal UI &rarr;
          </a>
        </div>
      </div>
    </section>
  );
};
