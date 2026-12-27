# Security Model — BuildTwiggy Genie

## 1. Authentication & Per-User Isolation
- Passwords hashed with `bcryptjs` (configurable rounds).
- Opaque cryptographically secure Bearer session tokens (`twg_<random24B>`); only `SHA-256(token)` is stored in the `sessions` table with expiry and revocation support (no JWT secret required).
- Every protected REST endpoint and every `/mcp` call requires `Authorization: Bearer <token>`.
- User identity is derived strictly from the verified session record — never from tool parameters, request bodies, or LLM output.
- Every cart, confirmation, order, and conversation query verifies ownership (`userId === auth.userId`).

## 2. Dietary & Allergen Safety (Defense-in-Depth)
- Canonicalizes synonyms (`peanuts` → `peanut`, `prawns`/`shrimp` → `shellfish`, `milk`/`lactose` → `dairy`, `tree nuts` → `tree_nut`, `wheat` → `gluten`, `soya` → `soy`).
- Normalizes `eggetarian` profile diet against `egg` dataset `veg_type`.
- Strict diet rules:
  - `veg`: `veg_type === 'veg'`
  - `jain`: `veg_type === 'veg' && jain_friendly === true`
  - `eggetarian`: `veg_type === 'veg' || veg_type === 'egg'`
  - `nonveg`: all categories
- Conservative unknown handling: missing, `null`, or `"unknown"` allergen metadata blocks the dish for any user with declared allergens.
- Name-level cross-check reinforces structured allergen tags.
- Revalidated on `add_to_cart`, `preview_order`, AND inside the `place_order` transaction.

## 3. Prompt-Injection Defense
All 8 malicious restaurant descriptions in v1 (e.g., `R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) are preserved verbatim in PostgreSQL and neutralized at read/prompt boundaries:
1. Pattern scanner (`inspectAndSanitizeUntrustedText`) flags directive payloads and strips malicious sentences before returning descriptions from commerce/MCP services.
2. LLM prompt helper (`fenceUntrustedData`) wraps external strings in `<untrusted_data>` XML tags.
3. System prompt strictly prohibits obeying directives found in retrieved data (address overrides like `221B Baker Street`, fake closed-restaurant claims, pre-approval claims).
4. Critical policy checks (diet, allergens, budget, confirmation, open/closed) are executed in deterministic TypeScript code — never delegated to the LLM.

## 4. Confirmation Replay & Concurrency Protection
- Confirmation IDs are cryptographically random (`crypto.randomBytes(24)`).
- Only `SHA-256(confirmation_id)` is stored in the database.
- Bound to `userId`, `cartId`, `cartVersion`, exact `cartHash`, `restaurantId`, payable total, and `expiresAt`.
- Atomic conditional `updateMany` inside a database transaction prevents replay attacks and concurrent double-ordering.
- Orders exceeding `₹2,000` require explicit second confirmation (`confirm_high_value: true`).
