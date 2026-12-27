# BuildTwiggy Genie

AI food-ordering platform implementing the mandatory M1–M7 requirements:

- **Commerce API** (`services/api`): Express.js + Zod + Prisma + PostgreSQL.
- **MCP Server** (`services/mcp`): Official `@modelcontextprotocol/sdk` Streamable HTTP transport at `/mcp` with opaque Bearer token auth and the 8 required tools.
- **AI Agent & Web App** (`services/agent`, `apps/web`): LangGraph.js + Anthropic Claude API calling the exact same 8 MCP tools (deterministic fallback when `ANTHROPIC_API_KEY` is unset).

---

## Requirements (M1–M7)

| Req | Marks | Verification |
|---|---:|---|
| **M1. Authentication & Data Model** | 10 | `tests/integration/auth-eval.test.ts` (opaque Bearer sessions, fresh user per `POST /api/eval/token`, strict `401`) |
| **M2. Commerce API** | 15 | `tests/unit/eta-pricing.test.ts`, `tests/integration/mcp-server.test.ts` |
| **M3. MCP Server & Integration** | 20 | `tests/integration/mcp-server.test.ts` (Streamable HTTP `/mcp`, exact 8 tools) |
| **M4. AI Agent & Ordering Workflow** | 20 | `tests/e2e/ordering-flow.test.ts` (multi-turn, preview before order, tracking) |
| **M5. Security & Guardrails** | 15 | `tests/unit/dietary-security.test.ts`, `tests/security/adversarial.test.ts` |
| **M6. Evaluation Framework** | 10 | `scripts/evaluate.ts` (30 intents + 6 security scenarios) |
| **M7. Engineering Quality** | 10 | Modular TypeScript monorepo, Zod validation, Prisma schema, Jest suite |

---

## Evaluation Token Contract (`POST /api/eval/token`)

```json
// Request
{ "diet": "veg", "allergens": [], "city": "Kolkata", "budget": 500 }

// Response (200 OK)
{ "token": "twg_..." }
```

Each call creates a fresh isolated user and stores only the SHA-256 hash of the opaque Bearer token in `sessions`.

---

## MCP Tools (`/mcp`, Streamable HTTP + Bearer Auth)

1. `search_restaurants`
2. `get_menu`
3. `add_to_cart`
4. `view_cart`
5. `preview_order`
6. `place_order`
7. `track_order`
8. `cancel_order`

Connect MCP Inspector with `npx @modelcontextprotocol/inspector` → **Streamable HTTP** → `http://localhost:4000/mcp` → header `Authorization: Bearer <token>`.

---

## Setup & Run

```bash
npm install
cp .env.example .env            # Set DATABASE_URL and ANTHROPIC_API_KEY
docker compose up -d postgres   # Or use Neon PostgreSQL
npm run prisma:generate
npm run prisma:push
npm run seed
npm run dev:api                 # API + MCP at http://localhost:4000/mcp
npm run dev:web                 # Web UI at http://localhost:5173
```

---

## Bonus Features (+30 Marks)

- **Voice ordering:** Web Speech API microphone input + TTS readback toggle in chat (`apps/web/src/hooks/useVoice.ts`).
- **Hinglish support:** Natural Hinglish intent parsing and replies while preserving all safety checks.
- **Group ordering:** `POST /api/group-orders`, `GET /api/group-orders/:shareCode`, `POST /api/group-orders/:shareCode/items` with per-participant dietary/allergen enforcement.
- **Preference memory:** `GET /api/orders/usual` and `"Order my usual meal"` backed strictly by real PostgreSQL orders.
- **Live order tracking in chat:** `GET /api/events` SSE stream pushing `order_status` transitions directly into chat and order history.
- **Time & weather suggestions:** `GET /api/suggestions/context` combining IST meal window with live Open-Meteo weather (graceful fallback if offline).

---

## Test & Evaluate

```bash
npm run build:backend
npm run build:web
npm test                                  # 7/7 suites, 27/27 tests
npx tsx scripts/evaluate.ts --in-memory   # 36/36 (100%), 0 diet/allergen/budget violations
npm run eval                              # Run against live PostgreSQL
```
