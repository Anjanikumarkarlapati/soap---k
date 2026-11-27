# HealthConnect India — Enterprise Telemedicine Microservices Platform

HealthConnect Solutions India provides virtual doctor consultations, practitioner scheduling, and digital prescription workflows across a loosely coupled microservices architecture with Eureka service discovery, a load-balanced API Gateway, and HS256 JWT authentication.

## India Operations Contact

- **Organization:** HealthConnect Solutions India Pvt. Ltd.
- **Address:** Level 8, Prestige Meridian Tower, 29 MG Road, Bengaluru, Karnataka 560001, India
- **Care Desk Phone:** `+91 80 4129 6400` · Toll-Free `1800 102 4428`
- **Email:** `care.india@healthconnect.in`
- **Emergency Notice:** Call `112` or `108` (India Ambulance) for medical emergencies.

## Architecture Overview

| Service | Instances | Responsibility | CRUD & Workflow Endpoints |
|---|---|---|---|
| **Eureka Registry** | 1 | Dynamic service registration, heartbeats & eviction | `/eureka/apps`, `/eureka/apps/:appName` |
| **API Gateway** | 1 (Port `3000`) | Edge JWT verification, rate limiting, correlation IDs, round-robin load balancing | `/api/health`, `/api/system/status`, `/api/eureka/apps`, `/api/**` |
| **Auth Service** | 1 | Registration, login, bcrypt hashing, brute-force lockout, HS256 JWT issuance | `POST /api/auth/login`, `POST /api/auth/register`, `GET /api/auth/me`, `GET/POST /api/auth/users`, `PUT /api/auth/users/:id/active` |
| **Patient Service** | 1 | Least-privilege patient records | `GET/PUT /api/patients/me`, `GET/POST /api/patients`, `GET/PUT/DELETE /api/patients/:id` |
| **Practitioner Service** | 2 (Load-Balanced) | Specialist profiles, verification & availability slots | `GET/POST /api/practitioners`, `GET/PUT/DELETE /api/practitioners/:id`, `GET/PUT /api/practitioners/:id/availability` |
| **Appointment Service** | 2 (Load-Balanced) | Concurrency-safe booking, idempotency, reschedule, cancel & consultation rooms | `GET/POST /api/appointments`, `GET /api/appointments/me`, `GET/PUT/DELETE /api/appointments/:id`, `PUT .../cancel`, `PUT .../reschedule`, `POST .../start`, `POST .../complete`, `GET .../room` |
| **Prescription Service** | 1 | Draft → Review → Finalize immutable digital prescriptions | `GET/POST /api/prescriptions`, `GET /api/prescriptions/me`, `GET/PUT/DELETE /api/prescriptions/:id`, `POST .../finalize`, `GET /api/appointments/:id/prescription` |

## Deployment Instructions

### Option A: Live Node.js Microservices Runtime (AI Studio / Local)

```bash
cp .env.example .env          # Configure JWT_SECRET (32+ chars) and optional DEMO_PASSWORD
npm install
npm test                      # Run unit & integration suite (JWT, Eureka, LB, full CRUD, concurrency)
npm run build                 # Build production React SPA to ./dist
npm run dev                   # Start Eureka + 7 microservice instances + API Gateway + Frontend on :3000
```

Production start:

```bash
NODE_ENV=production npm start
```

### Option B: Spring Boot + PostgreSQL via Docker Compose (`healthconnect-platform/`)

```bash
cd healthconnect-platform
cp ../.env.example .env       # Set JWT_SECRET (32+ chars) and DB_PASSWORD
docker compose up --build
```

Open `http://localhost:3000`. The Spring Boot stack runs 2 replicas each of `practitioner-service` and `appointment-service` behind Spring Cloud Gateway and Netflix Eureka.

### Demo Accounts (`DEMO_DATA=true`, password `HealthConnect#2026`)

| Role | Email |
|---|---|
| Patient | `alex.morgan@healthconnect.dev`, `priya.shah@healthconnect.dev` |
| Practitioner | `meera.iyer@healthconnect.dev`, `james.okafor@healthconnect.dev`, `sofia.lindqvist@healthconnect.dev` |
| Admin | `admin@healthconnect.dev` |

## End-to-End Validation Checklist

1. **Gateway & Eureka Health**: `GET /api/health` returns `{"status":"UP","gateway":"UP","eureka":"UP"}`. Sign in as Admin and confirm `GET /api/system/status` shows all 5 services `UP` (2 replicas for Practitioner and Appointment services).
2. **JWT Security**: Unauthenticated requests to `/api/practitioners` return `401`. Patient access to `/api/system/status` returns `403`. Tampered or expired tokens are rejected at both the gateway and downstream services.
3. **Round-Robin Load Balancing**: Consecutive `GET /api/practitioners` calls alternate `X-Served-By-Instance` between `practitioner-service-1` and `practitioner-service-2`.
4. **Full CRUD Verification**: Execute `POST`, `GET`, `PUT`, and `DELETE` across `/api/patients`, `/api/practitioners`, `/api/appointments`, and `/api/prescriptions` through the API Gateway.
5. **Concurrency & Consultation Lifecycle**: Book an open slot as Patient, verify 24 concurrent booking attempts yield exactly 1 `201` and 23 `409`, start consultation as Practitioner, issue a `DRAFT` prescription (hidden from patient as `404`), complete consultation, finalize prescription (immutable `422` on edit/delete), and verify patient visibility (`200`).
6. **Automated Verification**: Confirm `npm test`, `npm run lint`, and `npm run build` all pass with zero errors.
