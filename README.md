# Caja Viva

**La caja registradora por voz y la libreta del fiado on-chain para las tienditas de México.**

El tendero dice *“cóbrale 45 pesos”* y aparece un QR de Solana Pay; al pagarse, el celular dice *“pago recibido, 45 pesos”*. Dice *“apúntale 80 a doña Rosa”* y el fiado queda registrado on-chain con un límite por cliente. Doña Rosa paga con un link y cada pago a tiempo suma a su **reputación on-chain, compartida entre todas las tiendas**: el buró de crédito del barrio. Si un fiado se vence, el agente le manda un recordatorio con la **voz clonada del tendero**.

| | |
|---|---|
| **Program ID (devnet)** | [`HibFUUddAfwthdEis8nrgFVCYYf6dPAuwaaRD96D4oU1`](https://explorer.solana.com/address/HibFUUddAfwthdEis8nrgFVCYYf6dPAuwaaRD96D4oU1?cluster=devnet) |
| **Demo en vivo (web)** | [`https://caja-viva-ten.vercel.app`](https://caja-viva-ten.vercel.app) |
| **Backend API (Railway)** | [`https://backend-production-315dedc8.up.railway.app`](https://backend-production-315dedc8.up.railway.app) |
| **APK Android** | [`Descargar APK (EAS Build)`](https://expo.dev/artifacts/eas/mt8u_Gj16t_EyMFgv08mSds5yAwyiDwiFHXnmM7Dw7c.apk) · [Ver build en Expo](https://expo.dev/accounts/asapadolfs-team/projects/caja-viva/builds/7ff85986-b0f0-4938-b7ea-28ed11ec61d6) |
| **Tienda demo (devnet)** | [`EZfzjqgu3REkwFWTAMEZEkhuLFcRC61NFB8MFiwmWDzm`](https://explorer.solana.com/address/EZfzjqgu3REkwFWTAMEZEkhuLFcRC61NFB8MFiwmWDzm?cluster=devnet) |
| **Demo pagar fiado (Don Beto)** | [`/pagar/.../Don Beto`](https://caja-viva-ten.vercel.app/pagar/EZfzjqgu3REkwFWTAMEZEkhuLFcRC61NFB8MFiwmWDzm/CYcorS7QF3EsRvyNuPXexE1iyefu6LeZ6hbgiifUeqg1) |
| **Demo reputación (Doña Rosa)** | [`/reputacion/.../Doña Rosa`](https://caja-viva-ten.vercel.app/reputacion/C4Asc9fFpeTEe3iofND2jggwhfkiyzKETzMAQmvFeXhd) |
| **Licencia** | [MIT](LICENSE) |

---

## Descargar e instalar el APK en Android

No necesitas compilar nada para probar la app en un celular **Android**:

1. **Descarga el archivo `.apk` (~73 MB):**
   - Desde el navegador de tu Android abre el enlace directo: **[Descargar APK de Caja Viva](https://expo.dev/artifacts/eas/mt8u_Gj16t_EyMFgv08mSds5yAwyiDwiFHXnmM7Dw7c.apk)**
   - *(También puedes abrir la [página del build en Expo](https://expo.dev/accounts/asapadolfs-team/projects/caja-viva/builds/7ff85986-b0f0-4938-b7ea-28ed11ec61d6) desde tu computadora y escanear el código QR con la cámara del celular).*
2. **Instala el APK:**
   - Abre el archivo descargado desde la barra de notificaciones o la carpeta **Descargas**.
   - Si Android pide permiso para instalar desde el navegador, toca **Configuración** → activa **Confiar en esta fuente / Permitir desde esta fuente** y confirma **Instalar**.
   - Si aparece el aviso de *Play Protect* (por ser un APK de hackathon fuera de Google Play), toca **Más detalles** → **Instalar de todas formas**.
3. **Abre Caja Viva y acepta el micrófono:**
   - Concede el permiso de **Micrófono** al iniciar. El APK ya viene preconfigurado con el backend en Railway, la web en Vercel y la **tienda de demo en Solana Devnet** (`EZfzjqgu3REkwFWTAMEZEkhuLFcRC61NFB8MFiwmWDzm`).
4. **Para escanear y pagar en la demo (Solana Devnet):**
   - Instala **[Phantom](https://play.google.com/store/apps/details?id=app.phantom)** o **[Solflare](https://play.google.com/store/apps/details?id=com.solflare.mobile)** en Android y activa **Devnet** (*Configuración → Ajustes de desarrollador → Modo de prueba → Solana Devnet*).

---

## Arquitectura

```
                    ┌──────────────────────────── Android (Expo) ───────────────────────────┐
                    │  🎤 mantener para hablar · QR Solana Pay · fiado · corte de caja        │
                    │  Mobile Wallet Adapter → firma init_store / set_agent / add_customer    │
                    └───────┬──────────────────────────────▲───────────────────┬────────────┘
             audio (POST /voz)│                 WebSocket  │ SaleEvent,        │ tx firmadas
                              ▼                 RepaidEvent│ sugerencias       ▼ por el tendero
  ┌────────────────────── backend (Fastify · Railway) ─────┴──────┐     ┌───────────────────────┐
  │ ElevenLabs STT → Claude + herramientas → ElevenLabs TTS        │     │                       │
  │  cobrar · apuntar_fiado* · consultar · corte_de_caja           │     │   Programa Anchor     │
  │  precio_sugerido (Firecrawl) · recordar_pago* (voz clonada)    │────▶│   caja_viva (devnet)  │
  │  * requieren “sí” del tendero en el siguiente audio            │ add │                       │
  │ onLogs + EventParser → WS   ·   cron 5 min: fiados vencidos    │fiado│  Store · Customer ·   │
  └──────────────────────────────┬─────────────────────────────────┘(agente)  Reputation      │
                                 │ links /pagar y solana:            │       └──────────▲────────────┘
                                 ▼                                   │                  │ pay_sale /
  ┌──────────────────────── web (Next.js · Vercel) ───────────────────┴────┐             │ pay_fiado
  │ /api/pay/sale · /api/pay/fiado  (Solana Pay Transaction Request)       │─────────────┘ (firma el
  │ /pagar/[store]/[customer] (nota de voz + pagar) · /reputacion/[wallet] │               cliente)
  └────────────────────────────────────────────────────────────────────────┘
                     /shared: IDL + tipos + cliente TS (lo usan web, backend y mobile)
```

### Programa (`/program`, Anchor 1.1)

| Cuenta | PDA | Campos |
|---|---|---|
| `Store` | `["store", owner]` | owner, agent, mint, sales_today, day_start, total_sales, fiado_outstanding, agent_daily_cap, agent_fiado_today, bump |
| `Customer` | `["customer", store, wallet]` | store\*, wallet, name (≤32), limit, owed, due_ts, bump |
| `Reputation` | `["rep", wallet]` | on_time, late, total_repaid, stores, bump — **una por wallet, compartida entre tiendas** |

\* `Customer.store` se agregó al spec para poder listar los clientes de una tienda con un filtro `memcmp`.

| Instrucción | Firma | Qué hace |
|---|---|---|
| `init_store(agent_daily_cap)` | owner | Crea la tienda con su mint de USDC |
| `set_agent(agent, agent_daily_cap)` | owner | Autoriza la llave del agente de voz y su tope diario |
| `pay_sale(amount)` | cliente | USDC del cliente → tendero. Acepta la `reference` de Solana Pay como cuenta extra. Emite `SaleEvent` |
| `add_customer(name, limit)` | owner | Alta de cliente + `init_if_needed` de su `Reputation` (`stores += 1`) |
| `add_fiado(amount, due_days)` | owner **o** agente | Respeta `limit`; si firma el agente, también `agent_daily_cap` (se reinicia cada 24 h). Emite `FiadoEvent` |
| `pay_fiado(amount)` | cliente | USDC → tendero; al liquidar suma `on_time` o `late`. Emite `RepaidEvent` |

Errores: `OverLimit`, `OverAgentCap`, `Unauthorized` (además de `ZeroAmount`, `Overpay`, `NameTooLong`, `Overflow`).

### Librerías de Solana

- **Anchor**: programa en Rust y cliente TS `@anchor-lang/core`, generado desde el IDL en `/shared`.
- **@solana/web3.js** y **@solana/spl-token**: en todo el monorepo.
- **@solana/pay**: `encodeURL` y `findReference` en web y backend.
- **Mobile Wallet Adapter**: `@solana-mobile/mobile-wallet-adapter-protocol-web3js`.

---

## Setup paso a paso

### 0. Requisitos

- Node 22+ y npm.
- Rust, Solana CLI 3.x y Anchor 1.1 (`avm`). En Windows úsalos dentro de **WSL (Ubuntu)**.
- Llaves de: Anthropic (Claude), ElevenLabs y Firecrawl. Twilio es opcional.

```bash
git clone https://github.com/Trejo14/caja-viva.git && cd caja-viva
npm install                 # workspaces: shared, web, backend
```

### 1. Programa (`/program`)

```bash
cd program
npm install
anchor build
npm test                    # = anchor test --validator legacy (7 tests)
```

Tests:

- la venta suma al día
- el fiado sobre el límite falla
- un desconocido no puede apuntar fiado
- el agente sobre su tope falla
- pagar a tiempo sube `on_time`
- pagar tarde sube `late`
- la reputación se comparte entre dos tiendas

Deploy a devnet:

```bash
solana config set -u devnet
solana airdrop 2            # o https://faucet.solana.com (≈2.5 SOL para el deploy)
anchor deploy --provider.cluster devnet
npm run sync-idl --prefix ..          # copia IDL y tipos a /shared
```

Datos de demo en devnet:

- Crea el mint de USDC de prueba y fondea al tendero, al cliente y a doña Rosa.
- Crea la tienda con su agente y una segunda tienda.
- Da de alta a doña Rosa en las dos tiendas.

```bash
ANCHOR_PROVIDER_URL=https://api.devnet.solana.com ANCHOR_WALLET=~/.config/solana/id.json \
  [TENDERO_PUBKEY=<wallet de tu celular>] npm run demo-setup
```

Al final imprime `USDC_MINT`, `DEMO_STORE` y `AGENT_SECRET_KEY` para los `.env`. Las llaves quedan en `program/.demo/`, que no se sube a git.

### 2. Cliente compartido (`/shared`)

Lo usan directamente web, backend y mobile; no se compila. Después de cada `anchor build`, corre `npm run sync-idl`.

### 3. Web (`/web`, Vercel)

```bash
cp web/.env.example web/.env.local      # RPC, MXN_PER_USDC, URL del backend
npm run dev:web                         # http://localhost:3000
```

- `GET/POST /api/pay/sale?store=&amount=&reference=`: Transaction Request que llama a `pay_sale`. `amount` va en USDC.
- `GET/POST /api/pay/fiado?store=&customer=&amount=`: llama a `pay_fiado`. Si no mandas `amount`, liquida todo.
- `GET /api/pay/status?reference=`: dice si un pago ya se confirmó.
- `/pagar/[store]/[customer]`: muestra la deuda, reproduce la nota de voz (`?nota=`) y paga con Wallet Adapter en escritorio o con el link `solana:` en el celular.
- `/reputacion/[wallet]`: se lee directo de la cuenta `Reputation`.

**Vercel:** importa el repo con *Root Directory* = `web`. El framework se detecta solo. Agrega las variables `NEXT_PUBLIC_*` de `.env.example`.

### 4. Backend (`/backend`, Railway)

```bash
cp backend/.env.example backend/.env     # llaves: Anthropic, ElevenLabs, Firecrawl, AGENT_SECRET_KEY…
npm run dev:backend                      # http://localhost:8080
```

| Ruta | |
|---|---|
| `POST /voz` (multipart `audio`, `store`) | STT → Claude con herramientas → TTS. Responde `{ texto, audioUrl, accion }` |
| `POST /texto` `{ store, texto }` | Lo mismo sin audio, para pruebas o como respaldo en la demo |
| `GET /tienda/:store` | Ventas de hoy, fiado y clientes con su reputación |
| `POST /recordatorio` `{ store, wallet }` | Nota de voz con la voz clonada + link `/pagar` (SMS por Twilio o link de WhatsApp) |
| `WS /ws?store=` | `SaleEvent`, `RepaidEvent`, `FiadoEvent` y `SugerenciaRecordatorio` (del cron cada 5 min) |
| `GET /audio/:id.mp3` | Audios generados |

Cómo funciona:

- **Confirmación obligatoria:** `apuntar_fiado` y `recordar_pago` solo dejan una acción pendiente por tienda. Se ejecutan únicamente si el siguiente audio del tendero es un “sí”, y esa decisión la toma el código, no el LLM. `cobrar` es inmediato: solo muestra un QR y es el cliente quien firma.
- **LLM:** Claude (`claude-opus-5-5`) con esfuerzo `low` para reducir la latencia de voz, y fallback del lado del servidor (`fallbacks: "default"`) por si el modelo rechaza una solicitud.
- **Voz clonada:** `npm run clone-voice -w @caja-viva/backend -- muestra.mp3 "Don Chuy"` imprime el valor de `ELEVENLABS_TENDERO_VOICE_ID`.
- **Precios:** Firecrawl hace scrape en formato JSON de las 2 URLs de `PRICE_SOURCES`, con caché de 6 h y respaldo en `backend/data/precios-respaldo.json`.

**Railway:** el servicio usa la raíz del repo; `railway.json` ya trae los comandos de build y de arranque. Agrega las variables de `.env.example` y define `PUBLIC_URL` con el dominio que te asigne Railway.

### 5. App Android (`/mobile`)

> Si solo quieres instalar la app lista para usar en tu celular, sigue la sección **[Descargar e instalar el APK en Android](#descargar-e-instalar-el-apk-en-android)** de arriba. Para compilarla tú mismo desde el código fuente:

```bash
cd mobile
npm install
cp .env.example .env          # EXPO_PUBLIC_BACKEND_URL, EXPO_PUBLIC_USDC_MINT, EXPO_PUBLIC_AGENT_PUBKEY…
npm run pregen-audio -w @caja-viva/backend --prefix ..   # (opcional) audios “pago recibido, N pesos”
npx expo run:android          # dev build (MWA necesita código nativo, no funciona en Expo Go)
npm run build:apk             # = eas build -p android --profile preview → APK
```

Pestañas de la app:

- **Caja:** micrófono gigante (mantén presionado), total del día, último movimiento y botones Sí/No para confirmar.
- **Cobro:** QR grande de Solana Pay con el monto en pesos. Se cierra con ✅ al llegar el `SaleEvent`.
- **Fiado:** cada cliente con su deuda, vencimiento y reputación, y un botón de recordatorio.
- **Corte:** resumen del día y el corte por voz.
- **Tienda:** conectar la wallet con MWA, `init_store`, `set_agent` y `add_customer`.

Para la wallet en el celular, instala Phantom o Solflare en devnet e importa `program/.demo/tendero.json`, o fondea tu propia wallet con `TENDERO_PUBKEY`.

> La grabación y la reproducción usan **`expo-audio`**, el reemplazo oficial de `expo-av`. `expo-av` dejó de mantenerse a partir del SDK 54 y esta app usa Expo SDK 58.

---

## Guion de demo (3 min)

1. **Caja:** “Cóbrale 45 pesos”. Aparece el QR, el cliente lo escanea con Phantom y la app dice *“pago recibido, 45 pesos”*.
2. “Apúntale 80 a doña Rosa”. La app responde *“¿Confirmo 80 pesos a doña Rosa?”*, el tendero dice “Sí” y el fiado queda on-chain, firmado por el agente.
3. “Apúntale 1000 a doña Rosa” se rechaza por `OverLimit`, y el agente lo explica en palabras simples.
4. El cron detecta que el fiado de don Beto está vencido y sugiere un recordatorio. El tendero lo manda: es una nota con su voz clonada más el link `/pagar`.
5. Don Beto paga desde el link y su reputación se actualiza. En `/reputacion/<wallet>` se ve su historial en las 2 tiendas.
