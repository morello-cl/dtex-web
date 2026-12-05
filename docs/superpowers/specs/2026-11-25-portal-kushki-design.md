# Pagos web con Kushki en el portal — diseño

Fecha: 2026-11-25 · Estado: borrador. La parte 1 (Saldo Sencillito) está
decidida por Marco y es la que se construye ahora; las partes 2 y 3 se diseñan
después.

## Intención

MUFIN va a certificar con Kushki los pagos web de pago único. En vez de un
banco de pruebas, se construyen directamente las páginas reales del portal de
comercios (`dtex.cl/portal`), ocultas hasta que la certificación termine: no
aparecen en el menú ni en `dtex.cl`, y se llega solo por URL directa.

Las páginas son tres tareas distintas, cada una en su propia pantalla:

1. **Saldo Punto Sencillito** (se construye ahora). El comercio digita cuánto
   cargar. La página muestra el saldo, el histórico de cargas y cómo se ha ido
   consumiendo el saldo.
2. **Mensualidad DTEx®** (después). Es un apartado de Configuración. Hay un plan
   por comercio que genera MUFIN, y el monto viene de la base de datos: el
   comercio no lo digita. Vence a los 10 días; si no se paga, se bloquea la app.
3. **Links de pago** (al final). El comercio digita el monto y una descripción,
   y comparte el link con su cliente por WhatsApp u otro canal. El dinero llega
   a la cuenta Kushki de MUFIN, que después se lo abona al comercio. Página
   propia con el histórico de links.

Mercado Pago no se reemplaza: convive con Kushki en las mismas pantallas, como
un medio más. Cada medio tiene su costo, que se traspasa al comercio.

## Metas (parte 1)

- Cargar saldo Sencillito con cuatro medios, uno por intento: débito (Webpay),
  crédito, Apple Pay y transferencia (Kushki), y Mercado Pago (Checkout Pro).
- Mostrar el recargo y el total de cada medio antes de pagar. Monto mínimo
  $10.000 y máximo $5.000.000. El comercio paga monto + recargo y se le
  acredita el monto completo.
- Mostrar el saldo actual y los movimientos del ledger (cargas y consumo).
- Una página de vuelta que muestra el estado real del pago, consultado a
  Tomahawk.
- Dejar publicado en `dtex.cl` el archivo de verificación de Apple Pay.

## No metas

- Mensualidad y links de pago (partes 2 y 3).
- Suscripciones (segunda etapa).
- Kajita / Kushki.js: solo si Kushki lo exige para certificar.

## Anti-metas

- Que otro comercio llegue a estas páginas: no están en el menú y se limitan a
  una lista de comercios autorizados.
- Que la web calcule montos o recargos, o que la llave privada de Kushki pase
  por la web. Todo eso lo hace Tomahawk.
- Que la página dé por pagado algo por lo que dice la URL de retorno: el estado
  sale de Tomahawk.
- Que un pago en el ambiente de pruebas de Kushki (UAT) acredite saldo real.
  `dev.dtex.cl` escribe en la base de producción.

## Restricciones

- Next.js 16 (App Router). Leer `node_modules/next/dist/docs/` antes de
  escribir código.
- Se reutiliza el portal existente: la sesión con `requireMe` y el header
  `x-token-dtex`, `PortalShell`, los colores `mufin-*` y el patrón de
  clientes de `src/lib/portal/*` (módulos sin `next/*`, probados con
  `node --test`).
- Contratos con Tomahawk en `docs/portal/contratos.md`.
- Ningún dato real de comercios en el código ni en los fixtures.

## Enfoques considerados

- **A. Banco de pruebas en la web**, que crea el webcheckout desde Next. Se
  descartó: Marco prefirió construir las páginas reales.
- **B. Páginas reales del portal, con el cobro en Tomahawk (elegido).** Igual
  que en el resto del portal, Tomahawk es la fuente de verdad: crea el intento
  de pago, fija el monto y el recargo, crea el cobro en Kushki con la llave
  privada, recibe el webhook y acredita. Lo que se certifica es lo mismo que irá
  a producción.

## Diseño (parte 1)

### Acceso

- Rutas: `/portal/saldo` (saldo, movimientos y formulario de carga) y
  `/portal/saldo/pago/[uuid]` (vuelta desde Kushki).
- Dentro del grupo `(panel)`, con el login del portal. No se agrega a `NAV`.
- Lista de comercios autorizados en una variable de entorno (UUIDs de
  comercio). Los demás reciben `notFound()`. Si la variable no existe, la
  página no está disponible para nadie.

### Pantalla de saldo

```
Saldo Punto Sencillito
Disponible  $123.456       (línea de crédito, deuda o saldo a favor)

Cargar saldo
Monto:  [ 20.000 ]   mínimo $10.000, máximo $5.000.000
Medio:  ( ) Débito (Webpay)   recargo $357   total $20.357
        ( ) Crédito           recargo $714   total $20.714
        ( ) Apple Pay         recargo $714   total $20.714
        ( ) Transferencia     recargo $200   total $20.200
[ Pagar $20.357 ]

Movimientos
25-11  Carga de saldo     +$20.000   saldo $143.456
24-11  Pago de cuenta      −$8.500   saldo $123.456
```

- Los recargos y totales los entrega Tomahawk para el monto digitado.
- «Pagar» crea la carga (`top_ups`, con clave de idempotencia), luego pide
  el checkout con el medio elegido y redirige a `checkout_url`.
- Apple Pay requiere Safari en un dispositivo Apple.

### Pantalla de vuelta

Consulta `GET /payment_intents/{uuid}` y muestra uno de estos estados:
aprobado, rechazado, vencido o en proceso. Si sigue en proceso, permite
volver a consultar. Un pago aprobado en UAT se rotula «pago de prueba: no se
acreditó saldo».

### Tomahawk (contrato propuesto por `tomahawk_8`, aprobado por Marco)

Tabla nueva `portal_payment_intents`: purpose, base_amount, surcharge,
total_amount, method, status (created, pending, approved, declined, expired),
environment (uat o prod) y credited_at.

- `POST /api/portal/v1/sencillito/top_ups` `{ amount, idempotency_key }` →
  `{ uuid }`.
- `POST /api/portal/v1/payment_intents/{uuid}/checkout`
  `{ method: debit | credit | apple_pay | transfer }` →
  `{ uuid, method, base_amount, surcharge, total_amount, checkout_url }`.
  Errores: 404, 409 INTENT_NOT_PAYABLE y 400 VALIDATION_ERROR.
- `GET /api/portal/v1/payment_intents/{uuid}` → estado.
- `GET /api/portal/v1/sencillito/balance` → `{ credit_line, debt, available,
  balance_in_favor }`.
- `GET /api/portal/v1/sencillito/movements?from&to&limit&cursor` →
  `{ items: [{ id, type, amount, sign, balance_before, balance_after,
  created_at, reference }], next_cursor }`.
- Webhook `POST /api/dtex/payments/kushki/v1/webhooks`:
  - verifica `X-Kushki-Signature` y rechaza la firma simple;
  - es idempotente y mueve el intento de estado;
  - si el intento está aprobado, acredita `deposito_comercio` **una sola vez**,
    con el descuento del crédito de bienvenida;
  - **solo acredita si environment = prod y la firma es la de prod.**

Contrato final en `docs/portal/contratos.md` §8. Incluye:

- `GET payment_methods` para los recargos;
- `redirectURL` armada por Tomahawk según el ambiente;
- la validación de `amount`;
- `environment` y `credited` en el intento;
- el vencimiento del intento a los 30 minutos.

### Apple Pay

- Pedir a soporte de Kushki el archivo de verificación de UAT y publicarlo en
  `public/.well-known/apple-developer-merchantid-domain-association`.
- Registrar el dominio en la Consola de Kushki y activar Apple Pay en el botón
  de pago.

## Lo que queda al constructor

- Nombres de variables de entorno y componentes; formato visual con los
  tokens del portal.
- Paginación de movimientos, siguiendo el patrón de Ventas y Abonos.
- Nombres legibles para cada `type` del ledger.

## Preguntas abiertas

- Para Kushki: si la certificación exige Kajita o Kushki.js; el fin de la Beta
  de Apple Pay.
- Para Marco: los valores de recargo de cada medio. Mientras no estén, Tomahawk
  usa valores de ejemplo.
- Parte 2: si MUFIN factura la mensualidad, y cómo se bloquea la app.
- Parte 3: boleta del comercio, vencimiento del link y si se puede pagar más de
  una vez.
