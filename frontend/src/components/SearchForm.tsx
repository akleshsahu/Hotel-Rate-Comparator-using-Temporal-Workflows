import React, { useMemo, useState } from 'react';
import { SearchFormData, SupplierBehaviorMode } from '../types';

interface SearchFormProps {
  loading: boolean;
  onSubmit: (data: SearchFormData) => void;
  onCancel: () => void;
}

function getDefaultDates(): { checkIn: string; checkOut: string } {
  const today = new Date();
  const checkInDate = new Date(today);
  checkInDate.setDate(today.getDate() + 1);
  const checkOutDate = new Date(today);
  checkOutDate.setDate(today.getDate() + 3);

  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  return { checkIn: fmt(checkInDate), checkOut: fmt(checkOutDate) };
}

function getNightsCount(checkIn: string, checkOut: string): number | null {
  const start = Date.parse(checkIn);
  const end = Date.parse(checkOut);
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) {
    return null;
  }
  return Math.round((end - start) / (1000 * 60 * 60 * 24));
}

const POPULAR_CITIES = [
  'Mumbai',
  'Delhi',
  'Bengaluru',
  'Goa',
  'New York',
  'London',
  'Tokyo',
  'Paris',
];

const BEHAVIOR_OPTIONS: { value: SupplierBehaviorMode; label: string }[] = [
  { value: 'normal', label: 'Normal (fast response)' },
  { value: 'delay', label: 'Delayed (~1.5s)' },
  { value: 'timeout', label: 'Timeout (>5s — auto-cancelled)' },
  { value: 'flaky', label: 'Flaky (fails 2x, succeeds on 3rd)' },
  { value: 'empty', label: 'Empty response (no hotels)' },
  { value: 'error', label: 'Server error (HTTP 500)' },
];

export const SearchForm: React.FC<SearchFormProps> = ({ loading, onSubmit, onCancel }) => {
  const defaults = useMemo(() => getDefaultDates(), []);
  const [city, setCity] = useState('');
  const [checkInDate, setCheckInDate] = useState(defaults.checkIn);
  const [checkOutDate, setCheckOutDate] = useState(defaults.checkOut);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [showSimulation, setShowSimulation] = useState(false);
  const [supplierAMode, setSupplierAMode] = useState<SupplierBehaviorMode>('normal');
  const [supplierBMode, setSupplierBMode] = useState<SupplierBehaviorMode>('normal');

  const nights = getNightsCount(checkInDate, checkOutDate);
  const activeSimCount =
    (supplierAMode !== 'normal' ? 1 : 0) + (supplierBMode !== 'normal' ? 1 : 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedCity = city.trim();
    if (!trimmedCity) {
      setValidationError('Please enter a city to compare hotel rates.');
      return;
    }
    if (!checkInDate || !checkOutDate) {
      setValidationError('Please select both check-in and check-out dates.');
      return;
    }
    if (Date.parse(checkOutDate) <= Date.parse(checkInDate)) {
      setValidationError('Check-out date must be after check-in date.');
      return;
    }

    setValidationError(null);

    const hasSimulation = activeSimCount > 0;
    onSubmit({
      city: trimmedCity,
      checkInDate,
      checkOutDate,
      ...(hasSimulation
        ? {
            simulation: {
              supplierA: { mode: supplierAMode },
              supplierB: { mode: supplierBMode },
            },
          }
        : {}),
    });
  };

  return (
    <form className="search-card" onSubmit={handleSubmit} noValidate>
      <div className="form-grid">
        <div className="form-field city-field">
          <label htmlFor="city">Destination</label>
          <div className="input-shell city-input-shell">
            <svg
              className="input-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
              <circle cx="12" cy="10" r="3" />
            </svg>
            <input
              id="city"
              type="text"
              className="city-input"
              value={city}
              onChange={(e) => {
                setCity(e.target.value);
                if (validationError) setValidationError(null);
              }}
              aria-label="City"
              autoComplete="off"
              disabled={loading}
              required
            />
            {city.length === 0 && (
              <span className="city-blur-placeholder" aria-hidden="true">
                City
              </span>
            )}
            {city.length > 0 && !loading && (
              <button
                type="button"
                className="clear-input-btn"
                onClick={() => setCity('')}
                aria-label="Clear city"
                title="Clear city"
              >
                &times;
              </button>
            )}
          </div>
        </div>

        <div className="form-field">
          <label htmlFor="checkInDate">Check-in</label>
          <div className="input-shell">
            <svg
              className="input-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect width="18" height="18" x="3" y="4" rx="2" ry="2" />
              <line x1="16" x2="16" y1="2" y2="6" />
              <line x1="8" x2="8" y1="2" y2="6" />
              <line x1="3" x2="21" y1="10" y2="10" />
            </svg>
            <input
              id="checkInDate"
              type="date"
              value={checkInDate}
              onChange={(e) => {
                setCheckInDate(e.target.value);
                if (validationError) setValidationError(null);
              }}
              disabled={loading}
              required
            />
          </div>
        </div>

        <div className="form-field">
          <div className="label-row">
            <label htmlFor="checkOutDate">Check-out</label>
            {nights !== null && (
              <span className="nights-chip">
                {nights} {nights === 1 ? 'night' : 'nights'}
              </span>
            )}
          </div>
          <div className="input-shell">
            <svg
              className="input-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect width="18" height="18" x="3" y="4" rx="2" ry="2" />
              <line x1="16" x2="16" y1="2" y2="6" />
              <line x1="8" x2="8" y1="2" y2="6" />
              <line x1="3" x2="21" y1="10" y2="10" />
            </svg>
            <input
              id="checkOutDate"
              type="date"
              value={checkOutDate}
              onChange={(e) => {
                setCheckOutDate(e.target.value);
                if (validationError) setValidationError(null);
              }}
              disabled={loading}
              required
            />
          </div>
        </div>
      </div>

      <div className="popular-cities-row">
        <span className="popular-label">Popular cities:</span>
        <div className="city-chips">
          {POPULAR_CITIES.map((popular) => {
            const isSelected = city.trim().toLowerCase() === popular.toLowerCase();
            return (
              <button
                key={popular}
                type="button"
                className={`city-chip${isSelected ? ' active' : ''}`}
                disabled={loading}
                onClick={() => {
                  setCity(popular);
                  if (validationError) setValidationError(null);
                }}
              >
                {popular}
              </button>
            );
          })}
        </div>
      </div>

      <div className="simulation-section">
        <div className="simulation-header">
          <button
            type="button"
            className="simulation-toggle"
            onClick={() => setShowSimulation((prev) => !prev)}
            aria-expanded={showSimulation}
          >
            <svg
              className="toggle-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="4" x2="20" y1="21" y2="21" />
              <line x1="4" x2="20" y1="14" y2="14" />
              <line x1="4" x2="20" y1="7" y2="7" />
              <circle cx="9" cy="7" r="2" fill="currentColor" />
              <circle cx="15" cy="14" r="2" fill="currentColor" />
              <circle cx="11" cy="21" r="2" fill="currentColor" />
            </svg>
            <span>Mock Supplier Simulation Controls</span>
            {activeSimCount > 0 && (
              <span className="sim-active-badge">{activeSimCount} active</span>
            )}
            <svg
              className={`chevron-icon${showSimulation ? ' open' : ''}`}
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

          {activeSimCount > 0 && (
            <button
              type="button"
              className="reset-sim-btn"
              disabled={loading}
              onClick={() => {
                setSupplierAMode('normal');
                setSupplierBMode('normal');
              }}
            >
              Reset to Normal
            </button>
          )}
        </div>

        {showSimulation && (
          <div className="simulation-panel">
            <div className="simulation-grid">
              <div className="form-field">
                <label htmlFor="supplierAMode">
                  <span className="supplier-dot dot-a" aria-hidden="true" />
                  Supplier A Behavior
                </label>
                <select
                  id="supplierAMode"
                  value={supplierAMode}
                  onChange={(e) => setSupplierAMode(e.target.value as SupplierBehaviorMode)}
                  disabled={loading}
                >
                  {BEHAVIOR_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label htmlFor="supplierBMode">
                  <span className="supplier-dot dot-b" aria-hidden="true" />
                  Supplier B Behavior
                </label>
                <select
                  id="supplierBMode"
                  value={supplierBMode}
                  onChange={(e) => setSupplierBMode(e.target.value as SupplierBehaviorMode)}
                  disabled={loading}
                >
                  {BEHAVIOR_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <p className="simulation-note">
              Test Temporal workflow guarantees live: <strong>Timeout</strong> cancels slow
              activities after 5s, <strong>Flaky</strong> triggers automatic retries, and{' '}
              <strong>Cancel Search</strong> cancels the in-flight workflow.
            </p>
          </div>
        )}
      </div>

      {validationError && (
        <div className="inline-error" role="alert">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" />
            <line x1="12" x2="12" y1="8" y2="12" />
            <line x1="12" x2="12.01" y1="16" y2="16" />
          </svg>
          <span>{validationError}</span>
        </div>
      )}

      <div className="form-actions">
        <button type="submit" className="btn-primary" disabled={loading}>
          {loading ? (
            <>
              <span className="btn-spinner" aria-hidden="true" />
              <span>Comparing Suppliers...</span>
            </>
          ) : (
            <>
              <svg
                className="btn-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <span>Find Best Rate</span>
            </>
          )}
        </button>

        {loading && (
          <button type="button" className="btn-cancel" onClick={onCancel}>
            Cancel Search
          </button>
        )}
      </div>
    </form>
  );
};
