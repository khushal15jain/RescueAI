# RescueGrid AI

**RescueGrid AI – Intelligent Disaster Response & Community Rescue Network**  
_"Connecting People. Coordinating Rescue. Saving Lives."_

---

## Key Capabilities

- **Landing Page & Preparedness Guide:** Overview of RescueGrid AI, disaster categories, safety checklists, and quick access to Emergency SOS and Volunteer onboarding.
- **Role-Based Authentication:** Secure `bcryptjs` password hashing, `httpOnly` JWT sessions, and protected portals for **Citizen**, **Volunteer**, **Rescue Team**, and **Administrator**.
- **Emergency SOS System:** Captures browser GPS (with manual coordinate fallback), address/landmark, affected count, contact info, date/time, and validated image uploads (`JPEG`/`PNG`/`WebP`, max 5 MB). Generates unique tracking IDs (`EMG-YYYY-XXXXXX`).
- **AI Emergency Classification Engine:** Uses `OPENAI_API_KEY` or `GEMINI_API_KEY` when configured, or falls back transparently to a deterministic **Rule-Based Keyword Engine** (never fabricating confidence scores). Extracts category, priority (`Critical`/`High`/`Medium`/`Low`), affected people count, medical requirements, and explanation.
- **Interactive Live Rescue Map:** Built with **Leaflet** + **OpenStreetMap**, displaying color-coded emergencies, rescue teams, shelters, resources, consented volunteers, layer filters, legend, GPS centering, and WebSocket live updates.
- **Computer Vision Damage Analysis:** Inspects uploaded disaster photographs for Floodwater, Waterlogged roads, Damaged infrastructure, Debris, and Structural damage via external Vision AI when configured, or provides an honest unconfigured state + optional clearly labeled demonstration preview.
- **Multilingual AI Assistant (English & Telugu):** Helps prepare SOS drafts (with one-click pre-fill), translates emergency phrases between English and Telugu (`తెలుగు`), and shares safety guidance.
- **Smart Resource Allocation:** Ranks rescue teams by Haversine distance, availability, capacity, and skill match; requires explicit human approval from an Administrator before assigning.
- **Admin Command Console:** 10 operational modules including real-time statistics, Recharts analytics, emergency triage & classification override, team/volunteer/shelter management, CSV report export, API reference, and Demo Data Reset.

---

## 1. Setting Up the Database

RescueGrid AI uses **PostgreSQL + Drizzle ORM**:

- **Local Development (Zero Setup):** Leave `DATABASE_URL` empty in `.env`. RescueGrid AI automatically initializes an embedded, disk-persisted PostgreSQL engine (**PGlite**) at `./data/pgdata` and creates all tables and demo records on first boot.
- **External / Replit PostgreSQL:** Set `DATABASE_URL` in `.env` (or Replit Secrets) to your PostgreSQL connection string (e.g., `postgresql://user:pass@host:5432/dbname?sslmode=require`). Tables and indexes are created automatically at startup, and you can also push schema via `npm run db:push`.

---

## 2. Configuring AI API Keys

1. Copy `.env.example` to `.env`.
2. Add either `OPENAI_API_KEY` (default model `gpt-4o-mini`) or `GEMINI_API_KEY` (default model `gemini-2.0-flash`).
3. If neither key is set, RescueGrid AI automatically runs in **Rule-Based Fallback** mode and clearly labels all outputs as rule-based.

---

## 3. Running Locally

```bash
npm install
cp .env.example .env
npm run check      # Verify TypeScript
npm run dev        # Starts Express + WebSocket + Vite dev server on http://localhost:5000
```

To reset or re-seed demonstration data from CLI:
```bash
npm run db:seed
```

---

## 4. Production Build & Start

```bash
npm run build
npm run start
```

---

## 5. Deploying on Replit

1. Import this repository into a new Replit workspace.
2. Add a **Replit PostgreSQL** database (Replit automatically injects `DATABASE_URL`).
3. Open **Secrets** in Replit and set:
   - `JWT_SECRET` (a strong random 64-character string)
   - `ADMIN_EMAIL` (your administrator login email)
   - `ADMIN_PASSWORD` (strong administrator password)
   - Optional: `OPENAI_API_KEY` or `GEMINI_API_KEY`
4. Click **Deploy** (`.replit` is already configured with `build = ["npm", "run", "build"]` and `run = ["npm", "run", "start"]` on port `5000`).

---

## 6. Testing the Deployment

1. Open `/api/health` — verify `"status": "ok"` and `"databaseMode": "postgres"`.
2. Open `/` — verify Landing Page renders and navigation buttons work.
3. Sign in or register a Citizen account, submit an SOS on `/sos`, and confirm it appears on `/map`.
4. Sign in as Administrator, review the emergency, assign a Rescue Team in **Resource Allocation**, and verify status updates in real time.

---

## 7. Troubleshooting Common Errors

- **`401 Unauthorized` on `/sos` or `/admin`:** Ensure cookies are enabled and `JWT_SECRET` is set consistently in production.
- **Database connection failure:** Verify `DATABASE_URL` includes `?sslmode=require` if required by your PostgreSQL provider.
- **Image upload rejected:** Ensure the file is `JPEG`, `PNG`, or `WebP` and under `5 MB`.
- **Map tiles not visible:** Check network/firewall access to `tile.openstreetmap.org`.
