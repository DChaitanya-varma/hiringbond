# Jobbers — Trusted Hiring Marketplace & Dual Job Portal Directory

A deployable full-stack **Job Portal Directory** built with **FastAPI + SQLAlchemy (PostgreSQL / SQLite)** and **React + Vite + TypeScript + Three.js**, designed around anti-ghosting refundable deposits, dual role-isolated directories, simulated Razorpay QR payment & escrow workflows, automated email outbox, and hybrid AI hiring tools.

## Project Structure

```text
jobbers/
├── backend/                # FastAPI REST API, workflow engine, AI & escrow services
│   ├── app/
│   │   ├── core/           # Config, database, JWT & RBAC security
│   │   ├── models/         # SQLAlchemy ORM models (Postgres & SQLite compatible)
│   │   ├── schemas/        # Pydantic v2 request/response schemas
│   │   ├── routers/        # Workflow, directory, AI, content, and admin endpoints
│   │   └── services/       # Escrow, QR simulator, email outbox, hybrid AI, seed data
│   ├── tests/              # Automated workflow & RBAC tests (pytest)
│   ├── .env.example
│   ├── requirements.txt
│   └── pyproject.toml
├── frontend/               # React + Vite + TypeScript + Tailwind + Three.js client
│   ├── src/
│   │   ├── api/            # Typed REST API client
│   │   ├── components/     # ThreeHeroCanvas, QrPaymentModal, PipelineStepper, OutboxDrawer, SeoHead
│   │   ├── context/        # Auth & role state
│   │   └── pages/          # Homepage, Directories, Detail Pages, Resume & Company Pages, Dashboards
│   ├── .env.example
│   └── package.json
├── .env.example
└── README.md
```

## Key Workflows & Scoring Pillars

1. **Navigation Workflow (`Homepage → Search → Listings → Detail → Applications → Dashboard`)**:
   - Interactive 4-level category taxonomy (`Industry → Department → Job Role → Skill`), persistent breadcrumbs, and role-aware navigation.
2. **Dual Registration & Strict Role Isolation**:
   - Separate Candidate and Company/Recruiter signup forms with tailored fields.
   - Candidates browse Companies & Jobs; Recruiters browse Candidates & manage their own pipelines; Recruiters cannot browse other recruiters.
3. **Membership Plans, Badges & Simulated Razorpay QR Flow**:
   - Candidate Plans (`Free Candidate`, `Verified Candidate`, `Premium Candidate`, `Elite Candidate`) & Company Plans (`Startup Employer`, `Professional Employer`, `Enterprise Employer`, `Hiring Partner`).
   - Interactive QR checkout modal with deterministic QR matrix SVG and simulated payment completion.
4. **Application Pipeline, Deposit Escrow & SLA Refund Rules**:
   - Stages: `Applied → Under Review → Shortlisted → Technical Interview → HR Interview → Selected / Rejected → Joined`.
   - Online (`meeting link`) & Offline (`venue address + Google Maps`) interviews, candidate Confirm/Reschedule loop, and interview-gated hiring decisions.
   - Automated & AI-evaluated refunds for rejection, onboarding completion, hiring freeze, position closure, SLA buffer expiry, and withdrawal with proof.
5. **Bespoke ThreeUI + Editorial Design & Dynamic SEO**:
   - Interactive Three.js WebGL spatial trust lattice hero, editorial typography, dynamic `<title>`/`<meta>`/OpenGraph tags, and JSON-LD structured schemas (`JobPosting`, `Organization`, `Person`).

## Quick Start (Local Development)

### 1. Backend (`backend/`)
```powershell
cd backend
copy .env.example .env
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```
API docs: `http://localhost:8000/docs`

### 2. Frontend (`frontend/`)
```powershell
cd frontend
copy .env.example .env
npm install
npm run dev
```
App URL: `http://localhost:5173`

### 3. Switching to Online PostgreSQL (Supabase / Neon / Render)
No local PostgreSQL installation is required. Update `DATABASE_URL` in `backend/.env`:
```env
DATABASE_URL=postgresql+psycopg://USER:PASSWORD@HOST:5432/DBNAME?sslmode=require
```

### 4. Deploying to Render (GitHub Blueprint or Separate Services)

`render.yaml` in the repository root configures both the **FastAPI Web Service (`jobbers-api`)** and the **React Static Site (`jobbers-web`)** with SPA rewrite routing (`/* -> /index.html`).

1. Commit and push `render.yaml` + latest changes to your GitHub repo (`.gitignore` excludes `.env`, `.venv`, and `node_modules`).
2. In Render Dashboard → **New + → Blueprint** (or create Web Service + Static Site separately):
   - **`jobbers-api` (Web Service, Root Directory: `backend`)**:
     - Build Command: `pip install -r requirements.txt`
     - Start Command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
     - Health Check Path: `/health`
     - Environment Variables: `DATABASE_URL` (your Supabase/Postgres URL), `SECRET_KEY`, `CORS_ORIGINS=https://your-frontend.onrender.com`, `FRONTEND_URL=https://your-frontend.onrender.com`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, `NVIDIA_API_KEY`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` (leave `RESEND_API_KEY` empty when using Gmail SMTP).
   - **`jobbers-web` (Static Site, Root Directory: `frontend`)**:
     - Build Command: `npm install && npm run build`
     - Publish Directory: `dist`
     - Rewrite Rule: `/*` → `/index.html` (`Rewrite`)
     - Environment Variable: `VITE_API_BASE_URL=https://your-backend.onrender.com/api/v1`

### 5. Seeded Demo Accounts
- **Candidate (Elite)**: `aarav.sharma@example.com` / `Candidate@123`
- **Candidate (Fresher)**: `kabir.verma@example.com` / `Candidate@123`
- **Recruiter (Astra AI Labs)**: `talent@astra-ai.io` / `Recruiter@123`
- **Platform Admin**: `admin@jobbers.io` / `Admin@123`

### 6. Verification Commands
```powershell
# Backend workflow tests
cd backend
.\.venv\Scripts\python.exe -m pytest -v

# Frontend TypeScript & Vite production build
cd frontend
npm run build
```
