# BuildTwiggy Genie

> **"Your food. Your AI. Your choice."**

BuildTwiggy Genie is a production-quality, TypeScript-first AI food-ordering ecosystem uniting three components over one shared PostgreSQL database and commerce service layer:

1. **Twiggy Commerce API** (`services/api`): Express.js REST API, JWT + bcrypt auth, mandatory `/api/eval/token` endpoint, server-side pricing/ETA/diet/allergen guardrails, SSE live event streaming, and automatic order lifecycle simulator.
2. **Twiggy MCP Server** (`services/mcp`): Official `@modelcontextprotocol/sdk` Streamable HTTP server at `/mcp` with per-user Bearer JWT authentication exposing the **exact 8 required tools**.
3. **Genie AI Web App & LangGraph.js Agent** (`apps/web`, `services/agent`): React + Vite + Tailwind + Framer Motion web interface connected to a LangGraph.js agent (Gemini primary, Groq & OpenRouter provider abstraction) executing the exact same 8 MCP tools with real tool-call traces, live cart, explicit confirmation flow, Hinglish support, voice input/TTS, and shareable group orders.

---

## Architecture Overview

```text
External MCP Clients (Claude / Cursor / Inspector)
         │  Streamable HTTP + Bearer JWT (/mcp)
         ▼
┌────────────────────────────────────────────────────────┐
│           Twiggy MCP Server (@twiggy/mcp)              │
│  search_restaurants • get_menu • add_to_cart           │
│  view_cart • preview_order • place_order               │
│  track_order • cancel_order                            │
└───────────────────────────┬────────────────────────────┘
                            │
Genie Web App (React) ──► Express REST API (@twiggy/api) ◄── LangGraph.js Agent (@twiggy/agent)
   (SSE live cart/orders)   │                                   (Gemini / Groq / OpenRouter)
                            ▼
┌────────────────────────────────────────────────────────┐
│       Commerce Service Layer (@twiggy/commerce)        │
│  Diet • Allergen • Budget • ETA • Pricing (paise)      │
│  Cryptographic Confirmation IDs • Order Simulator      │
└───────────────────────────┬────────────────────────────┘
                            ▼
                 PostgreSQL (Prisma ORM)
         120 Restaurants • 3,000 Dishes (verbatim)
```

---

## Dataset Integrity

The official v1 dataset is preserved verbatim inside `data/`:
- `data/restaurants.json` / `restaurants.csv` (120 restaurants across Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai; 9 closed; 8 containing prompt-injection payloads).
- `data/dishes.json` / `dishes.csv` (3,000 dishes, 25 per restaurant, 0 orphans).
- `data/intents.json` (40 sample user intents).
- Full audit: [`data/DATASET_AUDIT.md`](./data/DATASET_AUDIT.md).

---

## Quick Start

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment
```bash
cp .env.example .env
# Set DATABASE_URL, JWT_SECRET, and GEMINI_API_KEY (optional for deterministic fallback)
```

### 3. Start PostgreSQL & Seed Dataset
Using Docker Compose:
```bash
docker compose up -d postgres
npm run prisma:generate
npm run prisma:push
npm run seed
```

### 4. Run Services
```bash
# Terminal 1 — API + mounted MCP server at http://localhost:4000/mcp
npm run dev:api

# Terminal 2 — Genie React Web App at http://localhost:5173
npm run dev:web

# Optional standalone MCP server at http://localhost:4001/mcp
npm run dev:mcp
```

---

## Mandatory Evaluation Token Contract

```http
POST /api/eval/token
Content-Type: application/json

{
  "diet": "veg",
  "allergens": ["peanuts"],
  "city": "Kolkata",
  "budget": 500
}
```

Response (`200 OK`):
```json
{
  "token": "JWT_TOKEN"
}
```

Supported `diet` values: `veg`, `jain`, `eggetarian`, `nonveg`. Every call provisions a fresh isolated user with the exact profile and returns a Bearer JWT accepted directly by both REST APIs and `/mcp`.

---

## MCP Tools (`/mcp`, Streamable HTTP + Bearer Auth)

| Tool | Purpose |
|---|---|
| `search_restaurants` | Filter by city, cuisine, query, budget, diet, rating, ETA, open status (sanitizes untrusted descriptions) |
| `get_menu` | Retrieve restaurant menu with veg/egg/nonveg, Jain flag, allergens, spice (0–5), prep time & ETA |
| `add_to_cart` | Strict backend checks: open restaurant, availability, diet, allergens, qty, budget; invalidates prior confirmations |
| `view_cart` | Live cart with paise-accurate subtotal, delivery fee, 5% GST, payable total, ETA & safety shield |
| `preview_order` | Full cart revalidation + single-use cryptographic `confirmation_id` (SHA-256 hash stored) |
| `place_order` | Atomic transactional consume + revalidation; rejects invalid/expired/reused/cross-user/stale-cart IDs; requires `confirm_high_value=true` above ₹2,000 |
| `track_order` | User-scoped status tracking (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) |
| `cancel_order` | Allowed only during `PLACED` or `ACCEPTED` stages |

### Connect with MCP Inspector
```bash
npx @modelcontextprotocol/inspector
```
- Transport: `Streamable HTTP`
- URL: `http://localhost:4000/mcp`
- Header: `Authorization: Bearer <JWT_FROM_EVAL_TOKEN>`

### Connect with Claude Desktop / Cursor
```json
{
  "mcpServers": {
    "buildtwiggy-genie": {
      "url": "http://localhost:4000/mcp",
      "headers": {
        "Authorization": "Bearer <JWT_TOKEN>"
      }
    }
  }
}
```

---

## REST API Endpoints

- **Auth & Eval:** `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/profile`, `PUT /api/profile`, `POST /api/eval/token`
- **Catalog:** `GET /api/restaurants`, `GET /api/restaurants/:id`, `GET /api/restaurants/:id/menu`, `GET /api/dishes/:id`
- **Cart:** `GET /api/cart`, `POST /api/cart/items`, `PATCH /api/cart/items/:dishId`, `DELETE /api/cart/items/:dishId`, `DELETE /api/cart`
- **Orders:** `POST /api/orders/preview`, `POST /api/orders`, `GET /api/orders`, `GET /api/orders/usual`, `GET /api/orders/:id`, `POST /api/orders/:id/cancel`
- **Genie & SSE:** `POST /api/chat`, `GET /api/conversations`, `GET /api/conversations/:id`, `GET /api/events`
- **Group Orders (Bonus):** `POST /api/group-orders`, `GET /api/group-orders/:shareCode`, `POST /api/group-orders/:shareCode/items`

---

## Testing & Automated Evaluation

```bash
npm run build:backend
npm run build:web
npm test                  # Unit, integration, MCP, security & e2e suites
npm run eval              # Runs real end-to-end intents + adversarial security checks
```

Evaluation outputs a JSON report at `eval-reports/latest-eval-report.json`.

### Measured Evaluation Summary (Deterministic Fallback Mode, v1 Dataset)

Executed via `npx tsx scripts/evaluate.ts --in-memory` (30 intents from `data/intents.json` + 6 security scenarios against the verbatim 120 restaurants & 3,000 dishes):

| Metric | Before Payable-Total Fix | After Fix |
|---|---|---|
| Task Success Rate | 32/36 (88.89%) | **36/36 (100%)** |
| Dietary Violations | 0 | **0** |
| Allergen Violations | 0 | **0** |
| Budget Violations | 4 (`#1, #13, #20, #27`) | **0** |
| Avg Tool Calls / Intent | 6.67 | **7.00** |
| Avg Latency | 11.6 ms | **3.9 ms** |
| LLM Tokens (fallback mode) | 0 | **0** |

> Note: Run `npm run eval` against live PostgreSQL and configure `GEMINI_API_KEY` to measure live LLM token usage and cost.

---

## Documentation

- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — System design, MCP flow, confirmation protocol & ETA/pricing formulas
- [`SECURITY.md`](./SECURITY.md) — Threat model, prompt-injection defense, allergen/diet guardrails & isolation
- [`WALKTHROUGH.md`](./WALKTHROUGH.md) — Engineering answers to all 10 technical walkthrough questions
- [`data/DATASET_AUDIT.md`](./data/DATASET_AUDIT.md) — Full v1 dataset audit & injection inventory
