# Link de pago TUU para la deuda de cobranza — diseño

Estado: borrador para aprobación de Marco (2026-12-14).

## Para qué

La operadora de cobranza manda a cada comercio un link propio. El comercio lo
abre, ve lo que debe, confirma y paga con tarjeta en la página de TUU. Cuando
TUU confirma, el pago queda registrado en cobranza y sale la factura, sin que
nadie lo digite.

## Decisiones de Marco

- El link es nuestro. El comercio confirma en nuestra página y desde ahí pasa a
  la web de pago de TUU (Payment Intent, `developers.tuu.cl/docs/payment-intent`).
- Al confirmar TUU:
  - el pago se registra igual que «Registrar pago», con forma de pago
    «Tarjeta (TUU)» y la transacción de TUU;
  - sale la factura automática por concepto.
- Se paga la deuda completa al generar el link: todos los meses pendientes más
  las cuotas vencidas. Si el pago falla o el comercio cancela, no se registra
  nada y el link sigue vigente hasta que vence.
- **Un link único por cobro.** Muestra lo que se va a pagar, deja de servir
  cuando el comercio paga y vence a los 7 días por defecto.
- La página vive en dtex.cl (opción A).
- Las URL van en inglés y en snake_case.

## Enfoques considerados

| Enfoque | Por qué sí / por qué no |
|---|---|
| **A. Página pública en dtex.cl** (elegido) | Es el sitio que el comercio conoce. Reutiliza el patrón de pago del portal (Kushki y Mercado Pago). En la etapa 2, el portal reutiliza los mismos datos con la sesión del comercio. |
| B. Página pública en cobranza.dtex.cl | Abre al público el panel interno y obliga a duplicarla en el portal en la etapa 2. |
| C. Mandar directo el link de TUU | El monto queda fijo al enviarlo y la documentación no dice cuánto dura el link. |

## Diseño

### Solicitud de pago (Marco, 2026-12-14)

- **Un link por cobro.** Cada link es una solicitud de pago. La operadora la
  genera desde la ficha con «Generar link de pago».
- **Qué se congela al generar:**
  - la lista de meses pendientes;
  - las cuotas vencidas;
  - el total.

  La página muestra exactamente eso.
- **Código:** un UUID v4 nuevo por solicitud. No es el id del cliente ni se
  deriva del RUT.
- **URL pública:** `https://dtex.cl/pay/<uuid>`.
- **Vencimiento:** 7 días por defecto. La operadora puede elegir de 1 a 30 días
  al generar el link.
- **Estados:** `pending`, `paid`, `expired`, `canceled`.
  - Pagada: el link muestra el comprobante (meses, total, fecha y folio de la
    factura) y no deja pagar de nuevo.
  - Vencida o anulada: muestra «Este cobro ya no está vigente, pide uno nuevo».
- **Cuándo se anula:**
  - si se genera otra solicitud para el mismo comercio (hay a lo más una
    `pending`);
  - si alguno de sus meses o cuotas se paga por otra vía (registro a mano);
  - si el comercio pasa a baja.
- **Qué muestra la página:** el nombre del comercio, los meses, las cuotas, el
  total y la fecha de vencimiento. No muestra RUT, teléfono ni correo.

### Flujo

1. **Generar y enviar.** La operadora genera el link en la ficha y lo copia o lo
   manda por WhatsApp. El mensaje de cobranza incluye el link vigente, si hay
   uno.
2. **Revisar.** El comercio abre `dtex.cl/pay/<uuid>`. Ve el detalle y el botón
   «Pagar $ X con TUU».
3. **Ir a TUU.** Al presionar el botón, la web pide a Tomahawk crear un intento
   de pago sobre la solicitud.
   - Tomahawk crea el Payment Intent en TUU con `x_reference` = uuid del
     intento. Es un intento nuevo cada vez, como exige TUU.
   - Devuelve la URL de TUU y la web redirige.
   - Si hay un intento abierto de menos de 30 minutos, se reutiliza.
4. **Volver de TUU.** TUU vuelve a `dtex.cl/pay/<uuid>/status/<intent_uuid>`.
   - Tomahawk arma `x_url_complete` y `x_url_cancel`; la web no las envía.
   - Esa página consulta el estado a Tomahawk, nunca a los parámetros de la URL.
5. **Confirmar.** El aviso de TUU a Tomahawk (`x_url_callback`) es la única
   fuente de verdad.
   - Tomahawk verifica `x_signature`: HMAC-SHA256 con la llave secreta, sobre
     los campos `x_` ordenados.
   - Es idempotente.
   - Con `x_result = completed` y credenciales de producción:
     - registra los pagos de los meses y cuotas de la solicitud, con forma de
       pago «Tarjeta (TUU)», la transacción de TUU como número de transacción y
       la factura automática;
     - deja la solicitud en `paid`;
     - en la bitácora, el usuario queda vacío y el origen es «link de pago TUU».
   - Con credenciales de prueba: queda aprobado y no registra nada, como en el
     saldo Sencillito.

### Casos de borde

- **Pagado mientras se anulaba:** TUU confirma el pago de una solicitud que se
  anuló o venció mientras el comercio estaba en TUU.
  - Tomahawk registra solo lo que siga pendiente.
  - El pago queda `needs_review`, con la diferencia, y aparece en Alertas para
    que la operadora lo resuelva: devolución o abono.
  - Nunca se registra dos veces un mes.
- **Sin deuda:** no se puede generar un link si el comercio no debe nada.
- **Link desconocido:** responde la misma página «no vigente», para no revelar
  si existió.
- **Doble clic:** se resuelve con la `idempotency_key` del intento, que genera la
  web.
- **Fuerza bruta:** Tomahawk limita las consultas por IP. La página lleva
  `noindex` y no aparece en ningún menú.

### Repartición

**Tomahawk (tomahawk_8)**
- Tabla de solicitudes de pago (uuid, cliente, ítems congelados, total, estado,
  `expires_at`, `created_by`).
- Intentos de pago con `purpose: "billing_debt"` y proveedor TUU. Se evalúa
  reutilizar `payment_intents` del portal.
- Anulación automática de una solicitud al pagar por otra vía y al pasar a
  baja.
- Endpoints públicos `/api/pay/v1/...` y webhook de TUU.
- Registro del pago con factura.
- Variable del link en las plantillas de WhatsApp.
- El contrato se escribe aparte, en `docs/portal/contratos.md` §10 y en el
  contrato de cobranza.

**Cobranza (collections)**
- En la ficha:
  - «Generar link de pago», con vencimiento de 7 días editable de 1 a 30;
  - el link vigente con «Copiar» y su estado;
  - los links anteriores.
- Pagos con forma de pago «Tarjeta (TUU)».
- Alertas de intentos en revisión.

**dtex.cl (este repo)**
- `src/app/pay/[uuid]/page.tsx`, con el detalle, el vencimiento y el botón, o
  el comprobante si ya se pagó.
- `src/app/pay/[uuid]/status/[intent_uuid]/page.tsx`, con el resultado
  consultado a Tomahawk.
- Sin sesión. Valida que la URL de checkout sea `https` y del dominio de TUU.

### Lo que queda para el constructor

- Los datos que TUU exige del cliente: nombre, apellido, correo y teléfono. Se
  toman de DTEx, y tomahawk_8 decide el respaldo si falta alguno.
- El formato exacto de la respuesta del POST de TUU. No está documentado y hay
  que confirmarlo en el ambiente de integración.

## Fuera de esta etapa (etapa 2)

- Que la operadora o el comercio elijan qué meses incluir en la solicitud, o un
  mes en específico.
- En el portal del comercio:
  - historial de pagos y pago pendiente;
  - «Pagar con TUU», con la sesión del comercio y los mismos endpoints.

## Abierto

- ¿El comercio paga un recargo por pagar con tarjeta, o MUFIN absorbe la
  comisión de TUU?
- Credenciales de producción de TUU (`x_account_id` y la llave secreta): ¿quién
  las saca y desde dónde?
