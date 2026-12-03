# Hotel Rate Comparator using Temporal Workflows

A full-stack hotel rate comparison engine built with **Node.js**, **TypeScript**, **Temporal SDK**, **Express.js**, and **React**.

Users search by city and check-in/check-out dates. The backend triggers a **Temporal Workflow** that queries two external supplier APIs (**Supplier A** and **Supplier B**) in parallel, handles transient failures with automatic retries, cancels slow suppliers exceeding 5 seconds, supports mid-flight user cancellation, and deterministically selects the lowest hotel rate.

---

## Architecture Overview

```
React Frontend (Vite + TS, :5173)
   │  POST /api/search-hotels
   │  POST /api/search-hotels/:workflowId/cancel (or HTTP abort)
   ▼
Express Backend API (:4000)
   ├── Starts / cancels Temporal workflow: hotelRateComparatorWorkflow
   └── Hosts Mock Supplier APIs:
         ├── GET /supplierA/hotels
         └── GET /supplierB/hotels
   │
   ▼
Temporal Server (:7233, Web UI :8233)
   │
   ▼
Temporal Worker (taskQueue: "hotel-rate-comparator")
   └── Executes hotelRateComparatorWorkflow:
         ├── fetchSupplierAHotels (parallel, 5s cancellation scope, 3 retry attempts)
         ├── fetchSupplierBHotels (parallel, 5s cancellation scope, 3 retry attempts)
         └── selectCheapestHotel (deterministic comparator: price → Supplier A → hotelId)
```

### Key Workflow Design Decisions

- **Parallel Execution**: `fetchSupplierAHotels` and `fetchSupplierBHotels` run concurrently via `Promise.all`.
- **5-Second Slow Supplier Timeout & Cancellation**: Each supplier call is wrapped in its own `CancellationScope` raced against a 5-second Temporal workflow timer (`sleep(5000)`). If a supplier exceeds 5 seconds, its activity scope is immediately cancelled (`ActivityCancellationType.TRY_CANCEL`), heartbeats propagate cancellation to abort the in-flight HTTP request via `AbortSignal`, and the workflow proceeds with the faster supplier's result.
- **Retry Policy for Transient Failures**: Activities are configured with `maximumAttempts: 3`, `initialInterval: '200ms'`, `backoffCoefficient: 2`. If a supplier fails twice with transient 5xx/network errors and succeeds on attempt 3, the workflow completes cleanly within the 5-second window.
- **Deterministic Tie-Breaking**: When both suppliers return the same lowest rate, `selectCheapestHotel` deterministically selects **Supplier A** (and breaks ties within the same supplier by `hotelId`).
- **Graceful Mid-Way User Cancellation**: Clicking **Cancel Search** in the UI (or aborting the HTTP request) sends a workflow cancellation request (`handle.cancel()`). The workflow propagates `CancelledFailure`, cancels both in-flight supplier activities, and terminates in Temporal with status `CANCELLED`.
- **Error vs. Empty Distinction**:
  - Both suppliers fail/time out → Workflow fails with `ApplicationFailure` (`SUPPLIERS_FAILED`), API returns HTTP `502`.
  - Both suppliers return empty lists → Workflow completes with `{ found: false, message: "No hotels found" }`, API returns HTTP `404`.

---

## Project Structure

```
Hotel Rate Comparator using Temporal Workflows/
├── package.json                  # npm workspaces root & convenience scripts
├── docker-compose.yml            # Local Temporal dev server + Web UI
├── backend/
│   ├── src/
│   │   ├── index.ts              # Express server entrypoint (:4000)
│   │   ├── server.ts             # Express app factory (/api/search-hotels, cancel, suppliers)
│   │   ├── types.ts              # Domain & workflow TypeScript types
│   │   ├── suppliers/
│   │   │   ├── mockData.ts       # Seed hotel catalogs for Supplier A & B
│   │   │   ├── mockRouter.ts     # Mock endpoints: /supplierA/hotels & /supplierB/hotels
│   │   │   └── rateSelector.ts   # Pure deterministic rate selection logic
│   │   └── temporal/
│   │       ├── activities.ts     # Supplier HTTP activities with heartbeats & AbortSignal
│   │       ├── workflows.ts      # hotelRateComparatorWorkflow
│   │       ├── worker.ts         # Temporal worker entrypoint
│   │       └── client.ts         # Temporal client connection helper
│   └── tests/
│       ├── unit/
│       │   ├── rateSelector.test.ts
│       │   └── mockSuppliers.test.ts
│       └── workflow/
│           └── hotelComparator.workflow.test.ts
└── frontend/
    └── src/
        ├── App.tsx               # Main application state, loading, error, cancel flow
        ├── api.ts                # Fetch API client with AbortController & cancel endpoint
        ├── types.ts              # Frontend TypeScript interfaces
        └── components/
            ├── SearchForm.tsx    # Search form + optional mock supplier simulation controls
            └── SearchResult.tsx  # Best rate card, supplier status pills, full offer table
```

---

## Prerequisites

- **Node.js** `>= 20.x` (tested on Node `v24.14.0`) and **npm** `>= 10.x`
- **Temporal Server** (via **Docker** using the included `docker-compose.yml`, OR the standalone [Temporal CLI](https://docs.temporal.io/cli))
  - *Note*: Running `npm test` does **not** require Docker or a running Temporal server — `@temporalio/testing` automatically spins up an embedded time-skipping test server.

---

## Setup & Running Locally

### 1. Install Dependencies

```bash
npm install
```

### 2. Start Local Temporal Server

**Option A — Docker Compose (recommended):**

```bash
npm run temporal:up
```

**Option B — Temporal CLI:**

```bash
temporal server start-dev
```

- Temporal gRPC endpoint: `localhost:7233`
- Temporal Web UI: `http://localhost:8233`

### 3. Run Backend, Temporal Worker, and Frontend

You can run each service in its own terminal:

```bash
# Terminal 1: Start Express Backend API + Mock Supplier APIs (http://localhost:4000)
npm run backend

# Terminal 2: Start Temporal Worker
npm run worker

# Terminal 3: Start React Frontend (http://localhost:5173)
npm run frontend
```

Or start all three together in one terminal:

```bash
npm run dev
```

Open **http://localhost:5173** in your browser.

---

## Available Scripts

| Script | Description |
| --- | --- |
| `npm run temporal:up` | Start local Temporal server + Web UI via Docker Compose |
| `npm run temporal:down` | Stop local Temporal Docker container |
| `npm run backend` | Run Express API & mock supplier servers in watch mode (`:4000`) |
| `npm run worker` | Run Temporal worker in watch mode |
| `npm run frontend` | Run React + Vite dev server (`:5173`, proxied to `:4000`) |
| `npm run dev` | Run backend, Temporal worker, and frontend concurrently |
| `npm run build` | Type-check and build both backend (`tsc`) and frontend (`tsc && vite build`) |
| `npm test` | Run all unit, mock supplier, Temporal workflow, and API integration tests |
| `npm run test:unit` | Run unit and mock supplier tests only |
| `npm run test:workflow` | Run Temporal workflow and Express+Temporal integration tests only |

---

## API Reference

### `POST /api/search-hotels`

Starts `hotelRateComparatorWorkflow` and returns the cheapest hotel across Supplier A and Supplier B.

**Request Body:**

```json
{
  "city": "New York",
  "checkInDate": "2026-08-10",
  "checkOutDate": "2026-08-12",
  "requestId": "optional-client-uuid",
  "simulation": {
    "supplierA": { "mode": "normal" },
    "supplierB": { "mode": "timeout" }
  }
}
```

**Success Response (`200 OK`):**

```json
{
  "workflowId": "hotel-search-...",
  "found": true,
  "hotelId": "ny-101",
  "name": "Midtown Grand Hotel",
  "price": 33600,
  "supplier": "Supplier B",
  "bestRate": {
    "hotelId": "ny-101",
    "name": "Midtown Grand Hotel",
    "price": 33600,
    "supplier": "Supplier B"
  },
  "allOffers": [...],
  "supplierResults": [...]
}
```

**Other Responses:**
- `400 Bad Request` — Missing city or invalid date range (`checkOutDate <= checkInDate`)
- `404 Not Found` — Both suppliers succeeded with empty results (`"No hotels found"`)
- `499` — Workflow cancelled mid-way by user
- `502 Bad Gateway` — Both suppliers failed or timed out (`SUPPLIERS_FAILED`)

### `POST /api/search-hotels/:workflowId/cancel`

Cancels an in-flight search workflow gracefully.

### Mock Supplier Endpoints

- `GET /supplierA/hotels?city=New%20York&checkInDate=2026-08-10&checkOutDate=2026-08-12`
- `GET /supplierB/hotels?city=New%20York&checkInDate=2026-08-10&checkOutDate=2026-08-12`

**Supported Simulation Query Parameters:**
- `mode`: `normal` | `delay` (~1.5s) | `timeout` (8s, triggers 5s workflow cancellation) | `empty` (`[]`) | `error` (HTTP 500) | `flaky` (fails `failCount` times with HTTP 503, then succeeds)
- `delayMs`: Custom delay in milliseconds
- `failCount`: Number of failures before succeeding in `flaky` mode (default: `2`)
- `fixedPrice`: Override first hotel price for deterministic comparisons

*(The React UI also includes a collapsible **"Show Mock Supplier Simulation Controls"** panel so every behavior can be tested interactively in the browser.)*

---

## Test Coverage

Run the entire suite with:

```bash
npm test
```

### Basic Scenarios

| Scenario | Expected Outcome | Covered In |
| --- | --- | --- |
| Supplier A cheaper | Returns Supplier A's result | `rateSelector.test.ts`, `hotelComparator.workflow.test.ts` |
| Supplier B cheaper | Returns Supplier B's result | `rateSelector.test.ts`, `hotelComparator.workflow.test.ts` |
| Both return same rate | Picks deterministically (Supplier A) | `rateSelector.test.ts`, `hotelComparator.workflow.test.ts` |
| Supplier A fails, B succeeds | Returns Supplier B's result | `hotelComparator.workflow.test.ts` |
| Both fail | Returns error (`SUPPLIERS_FAILED` / HTTP 502) | `hotelComparator.workflow.test.ts` |
| One returns empty | Uses available result | `rateSelector.test.ts`, `hotelComparator.workflow.test.ts` |
| Both return empty | Returns `"No hotels found"` (HTTP 404) | `rateSelector.test.ts`, `hotelComparator.workflow.test.ts` |

### Advanced Scenarios

| Scenario | Expected Behavior | Covered In |
| --- | --- | --- |
| One supplier takes >5s to respond | Slow activity is cancelled via `CancellationScope`; workflow proceeds with one result | `hotelComparator.workflow.test.ts` |
| Supplier A fails 2x before success | Succeeds on 3rd attempt within Temporal retry policy (`maximumAttempts: 3`) | `hotelComparator.workflow.test.ts`, `mockSuppliers.test.ts` |
| User cancels request mid-way | Workflow cancels in-flight activities and stops gracefully (`CANCELLED`) | `hotelComparator.workflow.test.ts` |

---

## Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `4000` | Express backend server port |
| `TEMPORAL_ADDRESS` | `localhost:7233` | Temporal server gRPC address |
| `TEMPORAL_NAMESPACE` | `default` | Temporal namespace |
| `TEMPORAL_TASK_QUEUE` | `hotel-rate-comparator` | Temporal task queue name |
| `SUPPLIER_API_BASE_URL` | `http://localhost:4000` | Base URL for mock supplier endpoints |
| `SUPPLIER_A_URL` | `${SUPPLIER_API_BASE_URL}/supplierA/hotels` | Override Supplier A endpoint URL |
| `SUPPLIER_B_URL` | `${SUPPLIER_API_BASE_URL}/supplierB/hotels` | Override Supplier B endpoint URL |
| `VITE_API_BASE_URL` | *(empty — uses Vite proxy)* | Optional API base URL for frontend |

---

## Known Limitations & Assumptions

1. **In-Memory Mock Supplier State**: `flaky` mode tracks attempt counters in memory on the backend process (keyed by workflow ID / `simulationKey`). Restarting the backend resets counters.
2. **Co-Hosted Mock Suppliers**: For developer ergonomics, `/supplierA/hotels` and `/supplierB/hotels` are mounted on the same Express server as `/api/search-hotels` (overridable via `SUPPLIER_A_URL` / `SUPPLIER_B_URL` if deployed separately).
3. **Currency & Pricing Model**: All prices are assumed to be total stay prices in INR (`₹`, `nightlyBasePrice * nights`, minimum 1 night). No currency conversion, taxes, or room-type normalization is applied.
4. **Synchronous HTTP Wrapper Around Workflow**: `POST /api/search-hotels` awaits `handle.result()` for simplicity. Because each supplier is bounded by a 5-second timeout, requests complete within ~5 seconds in the worst case. For longer workflows, an async start + polling/SSE pattern would be preferred.
5. **Jest Dynamic Import Flag**: `@temporalio/worker` uses dynamic `import()` to load its workflow bundler in Node, so backend Jest scripts pass `NODE_OPTIONS=--experimental-vm-modules`.
