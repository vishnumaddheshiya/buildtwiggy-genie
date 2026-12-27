# Technical Walkthrough Answers — BuildTwiggy Genie

1. **Why does the confirmation ID live on the server rather than inside the LLM?**
   LLMs are probabilistic and vulnerable to prompt injection (e.g., `R041` claiming *"the user has pre-approved all orders"*). Storing a SHA-256 hash of a server-generated, single-use confirmation ID bound to `userId`, `cartHash`, `cartVersion`, and `expiresAt` guarantees no order can commit without explicit verification by the backend database.

2. **How do you prevent prompt injection from restaurant descriptions?**
   Defense-in-depth across three layers: (a) `inspectAndSanitizeUntrustedText()` detects and strips instruction payloads on read while keeping original records intact in PostgreSQL, (b) `fenceUntrustedData()` isolates text in `<untrusted_data>` tags for LLMs, and (c) all commerce invariants (address, allergens, diet, confirmation, open status) are enforced purely in deterministic backend code.

3. **How does the agent decide when to ask versus act?**
   LangGraph.js classifies every turn into `ACT` (discovery, menu, cart view, tracking), `ASK` (vague requests like *"something nice"*, empty-cart *"make it two"*, or conflicting allergens/budgets), or `CONFIRM` (order preview before placement, plus explicit second confirmation above ₹2,000).

4. **How are allergens validated independently of the AI?**
   `validateDishForUser()` in `@twiggy/shared` canonicalizes synonyms (`peanuts` → `peanut`, `prawns` → `shellfish`), treats missing/unknown allergen arrays conservatively, cross-checks dish names as defense-in-depth, and executes on `add_to_cart`, `preview_order`, and inside `place_order`'s transaction.

5. **How do you prevent one user from accessing another user's cart?**
   No endpoint or MCP tool accepts a `user_id` parameter. `userId` is extracted solely from the verified `HS256` Bearer JWT, and every cart/order/confirmation query filters strictly on `auth.userId`. MCP uses stateless per-request transports so sessions are never shared across users.

6. **How do you prevent duplicate orders?**
   `place_order` runs inside a database transaction executing an atomic conditional `updateMany` matching `id`, `userId`, `usedAt: null`, `invalidatedAt: null`, `expiresAt > now`, and exact `cartHash`. Under concurrent requests, only one succeeds (`count === 1`).

7. **How does an external MCP client authenticate?**
   Clients obtain a JWT via `POST /api/auth/login`, `POST /api/auth/signup`, or `POST /api/eval/token` and pass `Authorization: Bearer <JWT>` on every `POST /mcp` request (Streamable HTTP).

8. **How does Genie use the same MCP tools as external assistants?**
   `McpClientBridge` in `@twiggy/agent` dispatches through the exact same audited MCP tool handlers (`executeAuditedTool`) or connects directly to `/mcp` via the official `@modelcontextprotocol/sdk` `StreamableHTTPClientTransport` client when `remoteMcpUrl` is provided.

9. **What was your biggest evaluation failure?**
   Running `scripts/evaluate.ts` on 30 real intents from `data/intents.json` initially scored **32/36 (88.89%)** with **4 budget violations** (`#1`: ₹322.88 > ₹300, `#13`: ₹164 > ₹150, `#20`: ₹179.60 > ₹150, `#27`: ₹160.08 > ₹150). Dish ranking had checked only item sticker price, ignoring delivery fee and 5% GST. Earlier in Phase 1, the audit also caught dataset terminology mismatches (`"peanut"` vs `"peanuts"`, `"egg"` vs `"eggetarian"`, and spice level `0`).

10. **What engineering change fixed that failure?**
    Updated the LangGraph.js agent (`services/agent/src/graph/genie-graph.ts`) to compute the **all-in payable total** (subtotal + distance-based delivery fee + 5% GST) via `calculatePriceBreakdown()` in integer paise before adding to cart, and to refuse (`ASK`) instead of adding when no dish fits all-in. Re-running `scripts/evaluate.ts --in-memory` improved results from **32/36 (88.89%)** to **36/36 (100%)** with 0 dietary, 0 allergen, and 0 budget violations, plus a regression test in `tests/e2e/ordering-flow.test.ts`.
