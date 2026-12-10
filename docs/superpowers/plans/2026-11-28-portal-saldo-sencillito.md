# Saldo Punto Sencillito (portal) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Páginas ocultas `/portal/saldo` (saldo, movimientos y carga con Kushki) y `/portal/saldo/pago/[uuid]` (vuelta del pago), contra el contrato §8 de Tomahawk.

**Architecture:** El cliente y la presentación son funciones puras en `src/lib/portal/sencillito.ts`, probadas con `node --test` y con `fetch` simulado, igual que en `payouts.ts`. Las páginas son Server Components del grupo `(panel)`. La carga funciona en dos pasos sin JS de cliente:
1. Un formulario GET con `?monto=` muestra los medios con sus recargos para ese monto.
2. Un formulario con server action crea la carga, pide el checkout y redirige a Kushki.

**Tech Stack:** Next.js 16.2 (App Router), React 19 y TypeScript, con `node --test`.

**Spec:** `docs/superpowers/specs/2026-11-25-portal-kushki-design.md` (parte 1) · Contrato: `docs/portal/contratos.md` §8.

## Global Constraints

- Leer `node_modules/next/dist/docs/` antes de escribir código Next: server actions, `redirect`, `notFound` y `searchParams`.
- `src/lib/portal/*.ts` no importa `next/*` (salvo `session.ts` y `actions.ts`) e importa con extensión `.ts`.
- La web nunca calcula recargos ni totales: los muestra tal como vienen de Tomahawk.
- Monto de carga: entero CLP entre 10.000 y 5.000.000.
- Un intento `approved` con `environment: "uat"` se rotula «Pago de prueba: no se acreditó saldo».
- Las páginas no se agregan a `NAV`. Solo las ven los comercios cuyo UUID está en `PORTAL_KUSHKI_MERCHANTS`, una lista separada por comas. Para los demás, o si la variable no existe, la respuesta es `notFound()`.
- La URL de checkout solo se acepta si es `https:` y su host corresponde al medio. Para los medios Kushki, `kushkipagos.com` o un subdominio; para `mercadopago`, `mercadopago.cl` o `mercadopago.com`, o un subdominio de ellos. Si no corresponde, se trata como error y no se redirige.
- Mercado Pago es un medio más: la lista de medios y sus recargos la entrega Tomahawk, y la web muestra solo los que vienen en la respuesta, en ese orden.
- Colores `mufin-*` y `PortalShell` existentes. Sin Framer Motion. No correr Prettier. Español neutro con tildes.
- Montos con `formatClp` de `src/lib/pay-services-money.ts`.
- Sin datos reales de comercios en los tests.

## Review Focus

1. **Doble envío del formulario Pagar:** la `idempotency_key` se genera en el render del paso 2 y viaja oculta. Un doble clic reenvía la misma clave, y Tomahawk devuelve el mismo intento. Test: `startTopUp` envía la clave recibida, sin generar otra.
2. **`?monto=` manipulado** (texto, decimales, negativo, fuera de rango o arreglo): `parseAmount` devuelve un error legible y no llama a Tomahawk.
3. **`checkout_url` a otro dominio** (`https://kushkipagos.com.evil.io`, `http://…`): se rechaza. También se rechaza una URL de Mercado Pago para un medio Kushki, o al revés. Test en `isCheckoutUrl`.
4. **Vuelta con un UUID ajeno o inexistente** (404): la página dice «No encontramos este pago». Los errores 401 van a ingresar y los 5xx a mantención.
5. **El intento vence entre el paso 1 y el 2** (409 `INTENT_NOT_PAYABLE`): mensaje «El pago venció. Vuelve a elegir el medio.». No redirige.

---

### Task 1: Cliente Sencillito

**Files:**
- Create: `src/lib/portal/sencillito.ts`
- Test: `src/lib/portal/sencillito.test.ts`

**Interfaces:**
- Consumes: `portalRequest`, `PortalApiError` de `./auth.ts`.
- Produces:
  - `type Method = "debit" | "credit" | "apple_pay" | "transfer" | "mercadopago"`
  - `type Balance = { credit_line: number; debt: number; available: number; balance_in_favor: number }`
  - `type Movement = { id: string; type: string; amount: number; sign: 1 | -1; balance_before: number; balance_after: number; created_at: string; reference: string | null }`
  - `type Movements = { items: Movement[]; next_cursor: string | null }`
  - `type MethodQuote = { method: Method; surcharge: number; total_amount: number }`
  - `type Intent = { uuid; purpose; amount; method: Method | null; surcharge: number | null; total_amount: number | null; status: "created" | "pending" | "approved" | "declined" | "expired"; environment: "uat" | "prod"; credited: boolean; credited_at: string | null; created_at: string; expires_at: string }`
  - `getBalance(jwt): Promise<Balance>`
  - `getMovements(jwt, cursor?: string): Promise<Movements>` (pide `limit=50`)
  - `getPaymentMethods(jwt, amount): Promise<MethodQuote[]>` (`purpose=sencillito_top_up`)
  - `createTopUp(jwt, amount, idempotencyKey): Promise<{ uuid: string }>` (acepta 200 y 201, y toma `uuid` del intento)
  - `checkout(jwt, uuid, method): Promise<{ checkout_url: string; total_amount: number }>`
  - `getIntent(jwt, uuid): Promise<Intent>`
  - `isCheckoutUrl(url: string, method: Method): boolean`

- [ ] **Step 1: Escribir los tests.** Usar los helpers `ok()` y `t.mock.method(globalThis, "fetch", …)` de `payouts.test.ts`.
  - `"rutas, query y JWT"`: cada función llama a la ruta exacta del §8 con `x-token-dtex`.
    - `getMovements("j","c1")` → `?limit=50&cursor=c1`.
    - `getPaymentMethods("j",20000)` → `?purpose=sencillito_top_up&amount=20000`.
    - `createTopUp` → POST con body `{"amount":20000,"idempotency_key":"k-1"}`.
    - `checkout("j","a/b","debit")` → `/api/portal/v1/payment_intents/a%2Fb/checkout` con body `{"method":"debit"}`.
  - `"formas inválidas → NETWORK"`: un monto como texto, un `sign` 0, un `method` desconocido, un `status` desconocido, un `environment` desconocido, `items` no arreglo y un `checkout_url` ausente lanzan `PortalApiError` con `code === "NETWORK"`.
  - `"isCheckoutUrl"`:
    - `true` para `("https://uat-webcheckout.kushkipagos.com/x","debit")`, `("https://kushkipagos.com/x","apple_pay")`, `("https://www.mercadopago.cl/checkout/v1/redirect?pref_id=1","mercadopago")` y `("https://mercadopago.com/x","mercadopago")`;
    - `false` para `("http://kushkipagos.com/x","debit")`, `("https://kushkipagos.com.evil.io/x","debit")`, `("https://evilkushkipagos.com/x","credit")`, `("https://www.mercadopago.cl/x","debit")`, `("https://kushkipagos.com/x","mercadopago")` y `("no es url","debit")`.
- [ ] **Step 2:** `npm test` → FAIL (no se encuentra el módulo `./sencillito.ts`).
- [ ] **Step 3: Implementar** con los validadores `num`, `str` y `malformed` del mismo estilo que `payouts.ts`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** `git commit -m "feat(portal): cliente de saldo Sencillito (contrato §8)"`

### Task 2: Presentación y reglas

**Files:**
- Modify: `src/lib/portal/sencillito.ts`
- Test: `src/lib/portal/sencillito.test.ts`

**Interfaces:**
- Produces:
  - `MIN_TOP_UP = 10_000`, `MAX_TOP_UP = 5_000_000`
  - `parseAmount(raw: string | string[] | undefined): { amount: number } | { error: string } | null`: `null` si viene vacío; acepta `"20.000"` y `"20000"`.
  - `kushkiAllowed(merchantUuid: string, list = process.env.PORTAL_KUSHKI_MERCHANTS): boolean`
  - `METHOD_LABEL: Record<Method, string>` = Débito (Webpay), Crédito, Apple Pay, Transferencia y Mercado Pago.
  - `movementLabel(type: string): string`
  - `intentView(i: Intent): { tone: "ok" | "test" | "error" | "wait"; title: string; note: string }`
  - `topUpError(e: unknown): string`

- [ ] **Step 1: Escribir los tests.**
  - `parseAmount`:
    - `"20.000"` → `{amount:20000}`, y `undefined` o `""` → `null`;
    - `"9999"` → `{error:"El monto mínimo es $10.000."}`;
    - `"5000001"` → `{error:"El monto máximo es $5.000.000."}`;
    - `"abc"`, `"100,5"`, `"-20000"` y `["20000","1"]` → `{error:"Ingresa un monto en pesos, sin decimales."}`.
  - `kushkiAllowed`:
    - `("m-1"," m-1 ,m-2")` → true;
    - `("m-3","m-1")` → false;
    - `("m-1", undefined)` → false;
    - `("", "")` → false.
  - `movementLabel`:
    - `deposito_comercio` → «Carga de saldo»;
    - `recarga` → «Recarga»;
    - `pago_cuenta` → «Pago de cuenta»;
    - `credito_bienvenida` → «Crédito de bienvenida»;
    - `credito_bienvenida_descuento` → «Descuento del crédito de bienvenida»;
    - `asignacion_credito` → «Asignación de crédito»;
    - un tipo desconocido `foo_bar` → «Foo bar».
  - `intentView`:
    - approved + prod → `ok` «Carga aprobada», con nota «Se acreditaron $20.000 a tu saldo.»;
    - approved + uat → `test` «Pago de prueba», con nota «Pago de prueba: no se acreditó saldo.»;
    - `declined` → `error` «Pago rechazado»;
    - `expired` → `error` «El pago venció»;
    - `created` o `pending` → `wait` «Estamos confirmando tu pago».
  - `topUpError`:
    - 409 `INTENT_NOT_PAYABLE` → «El pago venció. Vuelve a elegir el medio.»;
    - 400 `VALIDATION_ERROR` con `data {min,max}` → «El monto debe estar entre $10.000 y $5.000.000.»;
    - cualquier otro → «No pudimos iniciar el pago. Intenta de nuevo en unos minutos.».
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3: Implementar.** `PortalApiError` hoy solo guarda `retryAfterSeconds` y `reason`. Para el 400, `topUpError` usa el mensaje fijo con `MIN_TOP_UP` y `MAX_TOP_UP`, sin leer `data`. Así no hay que tocar `auth.ts`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** `git commit -m "feat(portal): reglas y textos de la carga Sencillito"`

### Task 3: Página `/portal/saldo` y acción de pago

**Files:**
- Create:
  - `src/app/portal/(panel)/saldo/page.tsx`
  - `src/components/portal/Sencillito.tsx`
  - `src/lib/portal/sencillito-actions.ts`
- Modify: `src/lib/portal/sencillito.ts`, para agregar `startTopUp`
- Test: `src/lib/portal/sencillito.test.ts`

**Interfaces:**
- Consumes: todo lo de las Tasks 1 y 2; `requireMe` y `SESSION_COOKIE` de `./session`; `formatClp`.
- Produces:
  - `startTopUp(jwt, amount, method, key): Promise<{ url: string } | { error: string }>` en `sencillito.ts`. Llama a `createTopUp`, luego a `checkout` y luego a `isCheckoutUrl(url, method)`. Atrapa los errores con `topUpError`. Si la URL no corresponde al medio, devuelve el error genérico.
  - `payTopUpAction(prev, fd)` (`"use server"`) en `sencillito-actions.ts`:
    - lee `amount`, `method` y `key` de `fd`;
    - vuelve a validar con `parseAmount` y que `method` esté en `METHOD_LABEL`;
    - vuelve a verificar `kushkiAllowed(me.merchant.uuid)`;
    - ante un error devuelve `{ error }`; si todo resulta, `redirect(url)` fuera del try.

- [ ] **Step 1: Escribir los tests de `startTopUp`.**
  - Flujo correcto: dos fetch (POST `top_ups` con la `key` recibida, luego POST `checkout`) → `{url}`.
  - Un checkout con `https://evil.io/x` → `{error}` genérico.
  - 409 en el checkout → el mensaje de vencido.
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** implementar `startTopUp`. **Step 4:** `npm test` → PASS.
- [ ] **Step 5: Página.**
  - **Acceso:** `const me = await requireMe(); if (!kushkiAllowed(me.merchant.uuid)) notFound();`. Usar `metadata = { title: "Saldo Sencillito", robots: { index: false, follow: false } }`.
  - **Datos:** `getBalance` y `getMovements(jwt, cursor)` en paralelo.
    - Un 404 del saldo muestra «Tu comercio no tiene Punto Sencillito.», sin formulario.
    - Un 401 redirige a `/portal/ingresar`, y otros errores a `/portal/mantencion`, como en `abonos/page.tsx`.
  - **Bloque saldo:** «Disponible» con `available`. Debajo va la línea de crédito, más la deuda o el saldo a favor si son distintos de 0.
  - **Paso 1:** un `<form method="get">` con `<input name="monto" inputMode="numeric">`, un texto de ayuda «Mínimo $10.000, máximo $5.000.000» y el botón «Ver medios de pago».
    - El error de `parseAmount` se muestra bajo el campo, con `role="alert"`.
  - **Paso 2:** si el monto es válido, `getPaymentMethods`.
    - Si esa llamada falla, se muestra «Los medios de pago no están disponibles en este momento.», sin romper la página.
    - Si responde, un form `action={payTopUpAction}` con hidden `amount` y `key` (`crypto.randomUUID()` en el render).
    - Un radio por medio, con `METHOD_LABEL`, el recargo y el total.
    - El botón es «Pagar», deshabilitado mientras `pending` (`useActionState`, en un client component dentro de `Sencillito.tsx`).
    - Nota: «Apple Pay funciona en Safari, en dispositivos Apple.»
  - **Movimientos:** una tabla con fecha y hora (`Intl`, `America/Santiago`), `movementLabel`, el monto con signo y el saldo posterior.
    - Si hay `next_cursor`, un link «Ver movimientos anteriores» a `?cursor=`.
    - Sin movimientos: «Aún no tienes movimientos.».
- [ ] **Step 6:** `npm run lint && npm run build` → sin errores.
- [ ] **Step 7:** `git commit -m "feat(portal): página oculta de saldo Sencillito con carga por Kushki"`

### Task 4: Vuelta del pago `/portal/saldo/pago/[uuid]`

**Files:**
- Create: `src/app/portal/(panel)/saldo/pago/[uuid]/page.tsx`

**Interfaces:**
- Consumes: `getIntent`, `intentView`, `kushkiAllowed`, `METHOD_LABEL` y `formatClp`.

- [ ] **Step 1: Página.**
  - Acceso: lo mismo que en la Task 3, incluido el `robots` noindex.
  - `getIntent(jwt, uuid)`. Un 404 muestra «No encontramos este pago.», un 401 redirige a ingresar y otros errores a mantención.
  - Muestra el `title` y la `note` de `intentView`, el monto, el medio, el recargo y el total si existen.
  - Si el tono es `wait`: un link «Volver a consultar» a la misma URL.
  - Siempre: un link «Volver a mi saldo» a `/portal/saldo`.
  - Nunca lee query params de Kushki para decidir el estado.
- [ ] **Step 2:** `npm run lint && npm run build` → sin errores.
- [ ] **Step 3: Verificación manual** con un Tomahawk simulado. Es un script Node en el scratchpad, fuera del repo, que responde a las rutas del §8 y apunta `checkout_url` a la propia vuelta local.
  - `PORTAL_TOMAHAWK_URL=http://localhost:4010 PORTAL_KUSHKI_MERCHANTS=<uuid del fake> npm run dev`.
  - Recorrer la carga completa.
  - Revisar: un monto inválido, el 409, la vuelta en approved/uat, la vuelta en pending y un comercio que no está en la lista (404).
  - Pantallas a 375 px y a 1440 px.
- [ ] **Step 4:** `git commit -m "feat(portal): página de vuelta del pago Sencillito"`

### Task 5: Documentación y versión

**Files:**
- Modify: `CLAUDE.md` (sección del portal, o una nueva «Pagos Kushki en el portal»), `package.json` (`version` a `0.24.0`).

- [ ] **Step 1:** Documentar en `CLAUDE.md`:
  - que `/portal/saldo` está oculta;
  - qué hace `PORTAL_KUSHKI_MERCHANTS`;
  - que el recargo lo calcula Tomahawk;
  - que el contrato está en `docs/portal/contratos.md` §8.

  Sin entrada en `/changelog`: la página no es pública todavía.
- [ ] **Step 2:** `npm test && npm run lint && npm run build` → todo verde.
- [ ] **Step 3:** `git commit -m "docs: saldo Sencillito oculto en el portal (0.24.0)"`

Fuera de este plan: el archivo de verificación de Apple Pay (cuando soporte de Kushki lo entregue, va a `public/.well-known/apple-developer-merchantid-domain-association`) y la carga de `PORTAL_KUSHKI_MERCHANTS` en Vercel, que hace Marco.
