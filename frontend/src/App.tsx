import React, { useRef, useState } from 'react';
import { cancelHotelSearch, SearchApiError, searchHotels } from './api';
import { SearchForm } from './components/SearchForm';
import { SearchResult } from './components/SearchResult';
import {
  HotelSearchSuccessResponse,
  SearchFormData,
  SupplierAttemptSummary,
} from './types';
import './App.css';

interface NoticeState {
  kind: 'error' | 'empty' | 'cancelled';
  title: string;
  message: string;
  workflowId?: string;
  supplierResults?: SupplierAttemptSummary[];
}

function generateRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export const App: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<HotelSearchSuccessResponse | null>(null);
  const [lastQuery, setLastQuery] = useState<SearchFormData | null>(null);
  const [notice, setNotice] = useState<NoticeState | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const activeWorkflowIdRef = useRef<string | null>(null);

  const handleSearch = async (formData: SearchFormData) => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    const requestId = generateRequestId();
    const workflowId = `hotel-search-${requestId}`;
    const controller = new AbortController();

    abortControllerRef.current = controller;
    activeWorkflowIdRef.current = workflowId;

    setLoading(true);
    setResult(null);
    setNotice(null);
    setLastQuery(formData);

    try {
      const data = await searchHotels(formData, {
        requestId,
        signal: controller.signal,
      });
      setResult(data);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setNotice({
          kind: 'cancelled',
          title: 'Search Cancelled',
          message:
            'The in-flight Temporal workflow and both supplier requests were cancelled gracefully.',
          workflowId,
        });
      } else if (err instanceof SearchApiError) {
        if (err.status === 404) {
          setNotice({
            kind: 'empty',
            title: 'No Hotels Found',
            message:
              err.message || 'Neither supplier returned available hotels for your selected stay.',
            workflowId,
            supplierResults: err.supplierResults,
          });
        } else if (err.status === 499 || err.cancelled) {
          setNotice({
            kind: 'cancelled',
            title: 'Search Cancelled',
            message: err.message || 'Search was cancelled by the user.',
            workflowId,
          });
        } else {
          setNotice({
            kind: 'error',
            title: 'Unable to Fetch Hotel Rates',
            message: err.message,
            workflowId,
            supplierResults: err.supplierResults,
          });
        }
      } else {
        setNotice({
          kind: 'error',
          title: 'Unexpected Error',
          message: err instanceof Error ? err.message : 'An unexpected error occurred.',
        });
      }
    } finally {
      if (activeWorkflowIdRef.current === workflowId) {
        abortControllerRef.current = null;
        activeWorkflowIdRef.current = null;
        setLoading(false);
      }
    }
  };

  const handleCancel = () => {
    const workflowId = activeWorkflowIdRef.current;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    if (workflowId) {
      void cancelHotelSearch(workflowId);
    }
  };

  return (
    <div className="page-shell">
      <div className="hero-banner">
        <div className="hero-inner">
          <div className="hero-eyebrow">
            <span className="pulse-dot" aria-hidden="true" />
            <span>Temporal Workflow Engine</span>
          </div>
          <h1>Hotel Rate Comparator</h1>
          <p className="hero-subtitle">
            Compare live hotel rates across Supplier A &amp; Supplier B in parallel with automatic
            retries, 5-second slow-supplier cancellation, and deterministic tie-breaking.
          </p>
          <div className="hero-pills">
            <span className="hero-pill">Parallel Execution</span>
            <span className="hero-pill">5s Auto-Cancel Scope</span>
            <span className="hero-pill">3&times; Retry Policy</span>
            <span className="hero-pill">Deterministic Selection</span>
          </div>
        </div>
      </div>

      <main className="app-container">
        <SearchForm loading={loading} onSubmit={handleSearch} onCancel={handleCancel} />

        {loading && (
          <div className="loading-card" role="status" aria-live="polite">
            <div className="loading-top">
              <div className="spinner" aria-hidden="true" />
              <div>
                <strong>Running Temporal workflow across Supplier A &amp; Supplier B&hellip;</strong>
                <p className="loading-hint">
                  Transient errors retry up to 3 times; any supplier slower than 5s is cancelled
                  automatically.
                </p>
              </div>
            </div>
            <div className="loading-track" aria-hidden="true">
              <div className="loading-bar" />
            </div>
          </div>
        )}

        {notice && !loading && (
          <div className={`notice-card notice-${notice.kind}`} role="alert">
            <div className="notice-header">
              <span className="notice-icon" aria-hidden="true">
                {notice.kind === 'empty' ? (
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="11" cy="11" r="8" />
                    <path d="m21 21-4.3-4.3" />
                    <line x1="8" x2="14" y1="11" y2="11" />
                  </svg>
                ) : notice.kind === 'cancelled' ? (
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="12" cy="12" r="10" />
                    <path d="m15 9-6 6" />
                    <path d="m9 9 6 6" />
                  </svg>
                ) : (
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
                    <line x1="12" x2="12" y1="9" y2="13" />
                    <line x1="12" x2="12.01" y1="17" y2="17" />
                  </svg>
                )}
              </span>
              <div>
                <h3>{notice.title}</h3>
                <p>{notice.message}</p>
              </div>
            </div>

            {notice.supplierResults && notice.supplierResults.length > 0 && (
              <ul className="notice-supplier-list">
                {notice.supplierResults.map((s) => (
                  <li key={s.supplier}>
                    <strong>{s.supplier}</strong>
                    <span className="notice-status-chip">{s.status}</span>
                    {s.error ? <span className="notice-err-detail">{s.error}</span> : null}
                  </li>
                ))}
              </ul>
            )}

            {notice.workflowId && (
              <div className="notice-workflow-link">
                <span>Workflow: </span>
                <code>{notice.workflowId}</code>
                <a
                  href={`http://localhost:8233/namespaces/default/workflows/${encodeURIComponent(
                    notice.workflowId
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  View in Temporal UI &rarr;
                </a>
              </div>
            )}
          </div>
        )}

        {result && !loading && <SearchResult result={result} query={lastQuery} />}
      </main>
    </div>
  );
};

export default App;
