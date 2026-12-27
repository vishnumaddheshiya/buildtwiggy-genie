# Architecture — BuildTwiggy Genie

## 1. Design Principles

1. **AI-Independent Commerce Core:** All pricing, ETA, dietary, allergen, budget, restaurant-status, and confirmation logic lives exclusively in `@twiggy/shared` and `@twiggy/commerce`.
2. **Single Source of Truth:** External MCP clients and Genie's internal LangGraph.js agent invoke the exact same 8 MCP tool handlers backed by PostgreSQL via Prisma ORM.
3. **Stateless Per-Request MCP Isolation:** `/mcp` creates a fresh `McpServer` + `StreamableHTTPServerTransport` per authenticated HTTP request bound solely to `req.auth.userId`, preventing cross-user session leakage.

## 2. Database Schema (PostgreSQL + Prisma)

13 normalized models in `prisma/schema.prisma`:
- `User`, `UserProfile` (exact diet enum, canonical allergens array, city, Decimal budget, UTC timestamps)
- `Restaurant` (`R001`–`R120`, original descriptions preserved verbatim)
- `Dish` (`D0001`–`D3000`, FK → `Restaurant`, `Decimal(10,2)` price, `veg_type`, `jain_friendly`, `spice_level`, `allergens[]`)
- `Cart` (1:1 per user, `version` integer bumped on every mutation) & `CartItem` (unique `(cartId, dishId)`)
- `OrderConfirmation` (`tokenHash` unique SHA-256, `cartHash`, `cartVersion`, `expiresAt`, `usedAt`, `invalidatedAt`, `requiresHighValueAck`)
- `Order` & `OrderItem` (immutable price/diet/allergen snapshots, lifecycle timestamps)
- `Conversation`, `Message`, `ToolExecution` (audit log with secret redaction)
- `GroupOrder` & `GroupOrderItem` (shareable code, per-user safety checks)

## 3. Pricing & ETA Models

### Decimal-Safe Pricing (Integer Paise)
All arithmetic executes in integer paise (`Math.round(rupees * 100)`):
- Delivery Fee: `₹0` if subtotal ≥ `₹499`; else `min(₹59, ₹29 + round(distanceKm × ₹4))`
- Tax: `5%` GST on food subtotal, rounded to nearest paisa
- Payable Total: `subtotal + deliveryFee + tax`

### Delivery ETA
`ETA = prep_minutes + travel_minutes`
- `distanceKm`: Haversine great-circle distance from restaurant `(lat, lng)` to user coordinates (or city centroid fallback)
- `travel_minutes = max(ETA_MIN_TRAVEL_MIN, ceil((distanceKm / ETA_AVG_SPEED_KMPH) * 60 + ETA_TRAFFIC_BUFFER_MIN))`
- Defaults: `24 km/h`, `5 min` traffic buffer, `8 min` minimum travel.

## 4. Order Confirmation State Machine

1. `preview_order` validates user, cart, open restaurant, dish availability, diet, allergens, budget, computes total/ETA, generates `cfm_<random24B>`, stores `SHA-256(confirmation_id)` + `cartHash` + `cartVersion` + `expiresAt`, and invalidates older unused confirmations for that cart.
2. Any cart modification (`add_to_cart`, update, remove, clear) or dietary/allergen/budget profile update increments `cart.version` and sets `invalidatedAt`.
3. `place_order` executes inside a database transaction: verifies hash lookup, ownership, `usedAt IS NULL`, `invalidatedAt IS NULL`, `expiresAt > now()`, fresh `cartHash`, fresh open/diet/allergen/price checks, high-value (> ₹2,000) second confirmation, then atomically executes `updateMany` with full conditional predicates. Only `count === 1` creates the `Order` and clears the cart.

## 5. LangGraph.js Agent Orchestration

```text
START → load_profile → execute_agent (ACT / ASK / CONFIRM via MCP tools) → END
```
- **ACT:** `search_restaurants`, `get_menu`, `view_cart`, `track_order`
- **ASK:** Vague/ambiguous requests, empty cart edits, conflicting constraints
- **CONFIRM:** `preview_order` required before `place_order`; explicit second confirmation above `₹2,000`
- Primary LLM: Gemini API native function calling (`gemini-2.5-flash`).
- Alternative providers: Groq & OpenRouter via OpenAI-compatible tool-calling adapter.
- Transparent fallback: When no API key is configured, runs deterministic intent planner over the exact same LangGraph graph and MCP tools (`provider: "deterministic-fallback"`).

## 6. Order Lifecycle Simulator

Background worker (`OrderSimulator`) advances orders automatically:
`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`
emitting live SSE events (`GET /api/events`). Cancellation is allowed only during `PLACED` and `ACCEPTED`.
