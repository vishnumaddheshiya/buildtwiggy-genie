# BuildTwiggy Genie — Order Food from Any AI Assistant Using MCP

BuildTwiggy Genie implements the **mandatory M1–M7 requirements** only (all optional/bonus features removed for maximum reliability and clarity):

1. **Commerce REST API** (`services/api`): Express.js + Zod + Prisma + PostgreSQL.
2. **Remote MCP Server** (`services/mcp`): Official `@modelcontextprotocol/sdk` Streamable HTTP transport at `/mcp` with strict opaque Bearer token authentication and the exact 8 tools.
3. **AI Ordering Agent & Web UI** (`services/agent`, `apps/web`): LangGraph.js agent (Gemini primary; Groq/OpenRouter abstraction; deterministic fallback when no LLM key is set) calling the exact same 8 MCP tools with explicit preview + confirmation flow.

---

## Requirement-to-Test Traceability (M1–M7)

| Req | Marks | Module(s) | Verification |
|---|---:|---|---|
| **M1. Authentication & Data Model** | 10 | `prisma/schema.prisma`, `packages/commerce/src/auth.service.ts`, `services/api/src/routes/eval.routes.ts` | `tests/integration/auth-eval.test.ts` (opaque Bearer sessions, fresh user per `POST /api/eval/token`, strict `401`) |
| **M2. Commerce API** | 15 | `packages/commerce/src/{restaurant,cart,order,order-simulator}.service.ts`, `services/api/src/routes/*` | `tests/unit/eta-pricing.test.ts`, `tests/integration/mcp-server.test.ts`, `tests/security/adversarial.test.ts` |
| **M3. MCP Server & Integration** | 20 | `services/mcp/src/{server,auth,transport}.ts`, `packages/validation/src/mcp.ts` | `tests/integration/mcp-server.test.ts` (`401` guard, exact 8 tools, full lifecycle) |
| **M4. AI Agent & Ordering Workflow** | 20 | `services/agent/src/{graph,tools,prompts,providers}/*` | `tests/e2e/ordering-flow.test.ts` (multi-turn, ACT/ASK/CONFIRM, preview before order, tracking) |
| **M5. Security & Guardrails** | 15 | `packages/shared/src/{dietary,security,pricing}.ts`, `packages/commerce/src/{confirmation,cart,order}.service.ts` | `tests/unit/dietary-security.test.ts`, `tests/security/adversarial.test.ts` |
| **M6. Evaluation Framework** | 10 | `scripts/evaluate.ts`, `data/intents.json` | 30 real intents + 6 security scenarios (`eval-reports/latest-eval-report.json`) |
| **M7. Engineering Quality** | 10 | Monorepo workspaces, Zod schemas, Prisma indexes, Jest + Supertest, docs | `npm run build:backend`, `npm run build:web`, `npm test` |

---

## Mandatory Evaluation Token Contract (M1)

```http
POST /api/eval/token
Content-Type: application/json

{
  "diet": "veg",
  "allergens": [],
  "city": "Kolkata",
  "budget": 500
}
```

Response (`200 OK`):
```json
{
  "token": "twg_..."
}
```

Each request creates a fresh isolated user with the supplied profile and stores only the **SHA-256 hash** of the opaque Bearer token in the `sessions` table (no JWT required).

---

## MCP Tools (`/mcp`, Streamable HTTP + Bearer Auth — M3)

1. `search_restaurants`
2. `get_menu`
3. `add_to_cart`
4. `view_cart`
5. `preview_order`
6. `place_order`
7. `track_order`
8. `cancel_order`

### MCP Inspector Connection
```bash
npx @modelcontextprotocol/inspector
```
- Transport: `Streamable HTTP`
- URL: `http://localhost:4000/mcp`
- Header: `Authorization: Bearer <token from POST /api/eval/token>`

### Claude Desktop / Cursor Configuration
```json
{
  "mcpServers": {
    "buildtwiggy-genie": {
      "url": "http://localhost:4000/mcp",
      "headers": {
        "Authorization": "Bearer <TOKEN>"
      }
    }
  }
}
```

---

## Quick Start

```bash
npm install
cp .env.example .env            # Configure DATABASE_URL (Docker or Neon) and optional GEMINI_API_KEY
docker compose up -d postgres   # Or use Neon PostgreSQL in .env
npm run prisma:generate
npm run prisma:push
npm run seed
npm run dev:api                 # REST API + MCP Server at http://localhost:4000/mcp
npm run dev:web                 # Web UI at http://localhost:5173
```

---

## Testing & Evaluation (M6)

```bash
npm run build:backend
npm run build:web
npm test                                    # All unit, integration, MCP, security, and e2e tests
npx tsx scripts/evaluate.ts --in-memory     # 30 intents + 6 security scenarios (exact v1 dataset)
npm run eval                                # Same suite against live PostgreSQL
```

Evaluation methodology:
- Runs 30 real user intents from `data/intents.json` plus 6 adversarial security tests (closed restaurant `R013`, invalid confirmation ID, confirmation replay, cross-user confirmation theft, modified cart after preview, concurrent duplicate placement).
- Reports task success rate, dietary violations, allergen violations, budget violations, average tool calls, average latency, and LLM token/cost estimates to `eval-reports/latest-eval-report.json`.
- **Key fix verified by evaluation:** Initial run scored **32/36 (88.89%)** due to 4 budget violations where dish filtering checked sticker price instead of all-in payable total (subtotal + delivery fee + 5% GST). Filtering on integer-paise all-in payable total raised the score to **36/36 (100%)** with 0 dietary, 0 allergen, and 0 budget violations.

---

## Additional Docs
- [`ARCHITECTURE.md`](./ARCHITECTURE.md)
- [`SECURITY.md`](./SECURITY.md)
- [`data/DATASET_AUDIT.md`](./data/DATASET_AUDIT.md)
