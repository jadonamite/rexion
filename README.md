# Rexion

Rexion turns tomorrow's weather into tonight's work. The evening before a hot day it tells an operator that tomorrow crosses their line and hands their workers a job card with the operator's own tasks and times. It starts with poultry farms in Nigeria, where a hot spell can kill a large share of a flock.

[![Watch the demo](https://img.youtube.com/vi/47nprIKe8mY/hqdefault.jpg)](https://youtu.be/47nprIKe8mY)

Demo video: https://youtu.be/47nprIKe8mY

Every evening at 21:00 Lagos time it buys tomorrow's maximum temperature for the farm's town from two independently run weather models on the [Telegraph](https://telegraphprotocol.com) network, pays for each answer with a receipt, and compares both against the operator's threshold (34 °C by default for poultry). The morning after the forecast day it buys what the temperature actually reached and grades the warning, so every forecast provider builds a public record for Nigerian towns.

## How it works

1. The farmer sets up a house: one of 61 Nigerian towns (searchable by town or state), a threshold, the gap between the two forecasts that counts as a disagreement (3 °C by default), how many hours' notice the workers need, spending caps, and the preparation tasks with a time for each. Rexion offers four starting tasks (drinking water, ventilation, misting where the house has the equipment, and the feeding plan) with their sources attached. It never fills in a clock time: the farmer enters and confirms every time.
2. At 21:00 Lagos time the runner buys two forecasts for tomorrow in that town:
   - MET Norway Locationforecast (ECMWF) from the `zk-sky-forecast2` miner, asked for the town by name.
   - 7Timer CIVIL-light (GFS) from the `wxf-7timer` miner, asked for the town centre rounded to 0.1°.
3. Each answer is checked before it counts: right town, tomorrow in Lagos and not another day, a temperature in range, and a model run no older than 30 hours. A failed check is recorded with its reason.
4. The decision:

   | Two usable forecasts | Result | Job card |
   | --- | --- | --- |
   | Both below the threshold and within the margin | `quiet` | none |
   | Either at or above the threshold, within the margin | `heat_job` | tasks shown |
   | More than the margin apart | `check_disagree` | tasks shown if either crosses, with a flag |
   | One missing, late, wrong place or wrong date | `check_no_forecast` | check manually |
   | Spending cap reached | `check_cap` | check manually |

   Only two agreeing forecasts below the line can produce "no action needed". Every failure tells the farmer to check by hand.

   A house can also ask for rain and cold night warnings. The same two answers carry them, so they cost nothing extra. Rain counts when MET Norway gives 1 mm or more for the day (it publishes no rain chance for Nigeria; a chance of 60% or more also counts) or 7Timer gives showers, rain or storms. A cold night counts when a forecast low is at or below the farm's limit. Each warning fires when either forecast says it, and the card says whether both or only one did. Each job belongs to a hot day, rain or a cold night, and a card shows only the jobs whose warning fired.
5. The job card is a link that opens on a phone. It lists the tasks in time order, both forecasts with provider, value, cost and receipt, and says it is a preparation reminder from an outdoor forecast, not a reading of the house and not veterinary advice.
6. At 10:00 Lagos time the next day the grader buys the observed daily maximum for each town and date that had runs. Station records come first; when no station exists within 50 km it uses ERA5 reanalysis and records which kind it was. Each run is graded `hit`, `false_alarm`, `miss`, `correct_quiet` or `manual_check`, and each provider gets its signed error.

## What reaches Telegraph

Requests are public on the network, so only two things leave the server: a town label from the fixed list ("Kano, Nigeria") or that town's fixed centre rounded to 0.1°, and a date. No farm location, name, phone number or house setting is ever sent. A test checks every request body for all 61 towns, and each purchase's public signal record (`/engine/v1/signal/{hash}`) shows the exact request.

## Spending controls

- Every purchase reserves its listed price in Postgres before any payment. One locked transaction checks the run cap, the house's daily cap and a daily budget for the whole agent wallet, so many houses cannot together drain it.
- The payment client refuses any 402 challenge above that reservation.
- A payment with an unknown outcome (connection dropped after paying) keeps its reservation, stops the run and marks it `payment_unconfirmed`. Rexion never retries it automatically or switches payment rail.
- New houses are limited to 5 per visitor and 100 in total per 24 hours.

## Proof

Real runs on 30 November 2026 against the Telegraph devnode, paid in test USDC through escrow on Sepolia:

| Town, threshold | ECMWF | GFS | Result | Cost |
| --- | --- | --- | --- | --- |
| Kano, 34 °C | 31.7 °C | 33 °C | `quiet`, no card | 0.02 USDC |
| Kano, 32 °C | 31.7 °C | 33 °C | `heat_job`, card with 06:00 and 06:30 tasks | 0.02 USDC |
| Lagos, 34 °C | 29.3 °C | 32 °C | `quiet`, no card | 0.02 USDC |

Signal records for the first Kano run: [ECMWF answer](https://devnode.telegraphprotocol.com/engine/v1/signal/0xf461a7bd53df12f85cf6492e78f7a5b1bcdebaca08d6518580797171663e2fdc). The observation miner check for Kano on 29 November returned 34 °C from ERA5; the two station miners had no record within 50 km of Kano.

133 tests cover the decision table, every failure path from recorded live responses, request privacy for every town, a 20-way concurrent reservation race, the wallet budget across separate operators, grading, the observation fallback, and the API routes.

## Run it

Prerequisites: Node 22 or later, pnpm, a Neon (or any Postgres 15+) database, and a wallet with test USDC deposited in Telegraph escrow on Sepolia.

```bash
pnpm install
cp .env.example .env.local        # then fill in the values below
node --env-file=.env.local --import tsx scripts/migrate.ts
node --env-file=.env.local ./node_modules/vitest/vitest.mjs run
pnpm dev
```

Create a house. The response holds the house id and an edit token, shown once:

```bash
curl -s -X POST http://localhost:3000/api/houses -H 'Content-Type: application/json' -d '{
  "town": "kano", "houseType": "open_sided",
  "thresholdC": 34, "marginC": 3, "leadHours": 4,
  "capRunUsdc": "20000", "capDayUsdc": "40000",
  "tasks": [
    { "label": "Fill and flush the water lines", "deadlineLocal": "06:00", "templateId": "water" },
    { "label": "Open the side curtains and check the fans", "deadlineLocal": "06:30", "templateId": "ventilation" }
  ],
  "confirmed": true
}'
```

Run it now instead of waiting for 21:00 (two paid forecasts, about 0.02 test USDC, 10 to 25 seconds):

```bash
curl -s -X POST http://localhost:3000/api/houses/$HOUSE_ID/run -H "Authorization: Bearer $EDIT_TOKEN"
```

Expected: `{"runId":"…","result":"quiet","showTasks":false,"gapC":1.3,"cardToken":null}` on a cool day, or `"result":"heat_job"` with a `cardToken` when either forecast reaches the threshold. Then read every request, response and receipt:

```bash
curl -s http://localhost:3000/api/houses/$HOUSE_ID/runs -H "Authorization: Bearer $EDIT_TOKEN"
curl -s http://localhost:3000/api/houses/$HOUSE_ID/runs/$RUN_ID -H "Authorization: Bearer $EDIT_TOKEN"
```

The public provider record is at `GET /api/record`.

## Configuration

| Variable | Meaning |
| --- | --- |
| `TELEGRAPH_BASE_URL` | Telegraph node, HTTPS only |
| `AGENT_PRIVATE_KEY` | The agent wallet's key. Keep it in `.env.local`, never in git |
| `PAY_RAIL` | `escrow` (default) or `exact` |
| `ESCROW_NETWORK` | Escrow chain, default `eip155:11155111` (Sepolia) |
| `PAY_NETWORK`, `PAY_ASSET` | Chain and USDC contract for the `exact` rail |
| `PAY_MAX_PER_CALL` | Most the agent will pay for one answer, in USDC base units (10000 = 0.01 USDC) |
| `DATABASE_URL` | Postgres connection string |
| `DATABASE_URL_UNPOOLED` | Optional direct connection for migrations and transaction tests |
| `CLIENT_HASH_SECRET` | 32+ characters; keys the hash used to limit house creation |
| `CRON_SECRET` | 32+ characters; the scheduler sends it as a bearer token |
| `GROQ_API_KEY` | Groq key for hold to speak (speech to text, then reading it into the form) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Keys that sign phone notifications (`npx web-push generate-vapid-keys`); without them the notify button stays hidden |
| `VAPID_SUBJECT` | Contact URL or `mailto:` sent to push services, default the site address |
| `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TOKEN` | Send from the WhatsApp Business number; without them nothing is sent and the sign-up form stays hidden |
| `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` | Check the signature on incoming webhook calls, and answer Meta's setup handshake |
| `WHATSAPP_DISPLAY_NUMBER` | The business number, digits only; the sign-up form links to it so people can confirm their own number |
| `WHATSAPP_WABA_ID` | Only used by `scripts/whatsapp/submit-template.ts` |
| `WHATSAPP_TEMPLATE_NAME`, `WHATSAPP_API_VERSION`, `SITE_URL` | Optional: template (default `rexion_evening_card`; `hello_world` works for a first test), Graph API version (default `v23.0`), site address for card links |

The wallet-wide daily budget lives in the database, 2 USDC by default: `UPDATE wallet_budget SET cap_day_usdc = 5000000;` sets it to 5 USDC. Moving to mainnet changes only the network and asset values and the funded wallet.

On Vercel, `vercel.json` schedules `/api/cron/daily` at 20:00 UTC (21:00 in Lagos, which has no daylight saving) and `/api/cron/grade` at 09:00 UTC.

## WhatsApp

The farmer and each worker can also get the evening card on WhatsApp. They enter a Nigerian number on the house page or the job card and tick a box that says what they will receive. The number is only pending until its owner sends `REXION <code>` to the business number from that phone (the form links to it), so nobody can sign up a number they do not hold; the code lasts 15 minutes. Rexion then sends one message per card to each opted-in number, only on the evenings the phone notifications fire (same heat, rain and cold conditions). The message is a Utility template, which Meta approves before any business-initiated send: `scripts/whatsapp/rexion_evening_card.json` holds it and `scripts/whatsapp/submit-template.ts` submits it to Meta. Replying STOP opts the number out of every house. Meta's webhook is `https://<site>/api/whatsapp`.

WhatsApp switches on once the business number's keys are set. On rexion.namite.xyz the evening card reaches phones through web push for now, and the WhatsApp form stays hidden.

Limits: messages go to single numbers only (the Cloud API has no group sending); a message Rexion starts needs an approved template; Meta's per-conversation pricing applies outside the test number.

## API

| Route | Access | Does |
| --- | --- | --- |
| `POST /api/houses` | anyone, rate limited | Create a house; returns `{id, editToken}` once |
| `GET`, `PATCH /api/houses/{id}` | edit token | Read or change settings |
| `POST /api/houses/{id}/run` | edit token | Run now |
| `GET /api/houses/{id}/runs` | edit token | Run history with card links and grades |
| `GET /api/houses/{id}/runs/{runId}` | edit token | Requests, responses, receipts, signal links |
| `GET /api/record` | public | Per-provider graded days and mean error |
| `GET`, `POST`, `DELETE /api/houses/{id}/whatsapp` | edit token | List, add or stop the farmer's WhatsApp number |
| `POST`, `DELETE /api/cards/{token}/whatsapp` | card link | A worker adds or stops their own WhatsApp number |
| `GET`, `POST /api/whatsapp` | Meta | Webhook handshake, and signed incoming messages (STOP) |
| `GET /api/cron/daily`, `/api/cron/grade` | `CRON_SECRET` | Scheduled jobs |

## Known limitations

- GFS answers do not echo a place name, so the location check for 7Timer rests on Rexion sending the fixed town centre.
- No weather station within 50 km has a record for the towns tested, so grades for Nigerian towns rest on ERA5 reanalysis. Each grade stores whether it came from a station or reanalysis.
- A `payment_unconfirmed` run needs a person to reconcile it against the escrow record.
- The heat trigger is the outdoor daily maximum only. The forecast intent returns no humidity, so there is no heat index.
- Grading scores the heat decision only. Rain and cold warnings are not graded yet.

## Layout

```
src/core/        decide, grade, grading, run, cap, houses, defaults, towns
src/telegraph/   x402 client, forecast intents and validators, observation buyer, miner ranking
src/db/          schema.sql (fresh databases), migrations/, queries
src/app/api/     houses, runs, record, cron, whatsapp
scripts/         migrate.ts
tests/           unit, route and database tests; fixtures/live holds recorded paid responses
```
