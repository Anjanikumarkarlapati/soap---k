# HealthConnect — PS047 Telemedicine & Virtual Consultation Engine

This platform covers virtual consultations, scheduling and digital prescriptions. It is built from Spring Boot microservices behind Spring Cloud Gateway, with Netflix Eureka for service discovery. The React frontend follows the visual language of the Figma reference *Friendly Accounting Services*: Work Sans display type, forest-green ink, mint surfaces, pill actions and flat 20px cards.

```
healthconnect-platform/
├── frontend/              React + Vite SPA (nginx in Docker)
├── api-gateway/           Spring Cloud Gateway: routing, JWT pre-check, rate limits, correlation IDs, CORS
├── eureka-server/         Netflix Eureka registry
├── auth-service/          Login, registration, JWT issuance, brute-force lockout, account admin
├── patient-service/       Patient profiles (least-privilege access)
├── practitioner-service/  Practitioner profiles + availability slots
├── appointment-service/   Concurrency-safe booking, reschedule/cancel, consultation lifecycle, rooms
├── prescription-service/  Draft → review → finalize prescriptions
├── common/                Shared JWT security, error model, audit log, load-balanced RestClient
├── docker-compose.yml
└── .github/workflows/ci.yml
```

## Run with Docker

```bash
cp .env.example .env   # set JWT_SECRET (32+ chars) and DB_PASSWORD
docker compose up --build
```

Open http://localhost:3000. Only the frontend is published. The gateway, Eureka and MySQL stay on the internal network. Practitioner and appointment services run 2 replicas each, and the gateway load-balances between them.

## Run locally (no Docker)

You need JDK 21+, Maven 3.9+, Node 20+ and MySQL 8 running on `localhost:3306`. Each service uses its own database (`auth_db`, `patient_db`, `practitioner_db`, `appointment_db`, `prescription_db`), created automatically on first start. Tables come from the JPA entities.

The default login is `root` / `root`. Override it with environment variables if yours differs:

| Variable | Default |
|---|---|
| `DB_HOST` / `DB_PORT` | `localhost` / `3306` |
| `DB_USER` / `DB_PASSWORD` | `root` / `root` |
| `DB_URL` | full JDBC URL, overrides the three above |

```powershell
# Windows PowerShell example
$env:DB_PASSWORD="your-mysql-password"; java -jar auth-service/target/auth-service-1.0.0.jar
```

```bash
mvn install -DskipTests
java -jar eureka-server/target/eureka-server-1.0.0.jar          # :8761
java -jar api-gateway/target/api-gateway-1.0.0.jar              # :8080
java -jar auth-service/target/auth-service-1.0.0.jar            # :8081
java -jar patient-service/target/patient-service-1.0.0.jar      # :8082
java -jar practitioner-service/target/practitioner-service-1.0.0.jar  # :8083
java -jar appointment-service/target/appointment-service-1.0.0.jar    # :8084
java -jar prescription-service/target/prescription-service-1.0.0.jar  # :8085
cd frontend && npm install && npm run dev                        # :5173, proxies /api to :8080
```

### Swagger / OpenAPI

| Swagger UI | What |
|---|---|
| http://localhost:8080/swagger-ui.html | Gateway: every service in one page ("Select a definition" dropdown) |
| http://localhost:8081/swagger-ui.html | auth-service |
| http://localhost:8082/swagger-ui.html | patient-service |
| http://localhost:8083/swagger-ui.html | practitioner-service |
| http://localhost:8084/swagger-ui.html | appointment-service |
| http://localhost:8085/swagger-ui.html | prescription-service |

Raw specs are at `/v3/api-docs` on each service. To call protected endpoints, run `POST /api/auth/login` and copy the `token` from the response. Then click **Authorize** and paste the token (without the `Bearer ` prefix).

### Demo accounts (`DEMO_DATA=true`)

All demo accounts use the password `HealthConnect#2026`.

| Role | Email |
|---|---|
| Patient | alex.morgan@healthconnect.dev, priya.shah@healthconnect.dev |
| Practitioner | meera.iyer@healthconnect.dev, james.okafor@healthconnect.dev, sofia.lindqvist@healthconnect.dev |
| Admin | admin@healthconnect.dev |

The demo practitioners get slots starting within the next hour, so the full flow can be tried right away: book → join → complete → prescribe → finalize.

## How the critical requirements are met

| Requirement | Implementation |
|---|---|
| No double booking | Unique DB keys on `slot_key` (practitioner + start) and `patient_key` (patient + start). A cancellation nulls both keys, so the time becomes bookable again. A violation returns **409**. |
| Idempotent retries | `Idempotency-Key` header, unique per patient. A retry returns the original appointment. |
| Atomic reschedule | A single row update of the slot and its keys, protected by `@Version` optimistic locking. |
| State lifecycle | `AppointmentStatus.canMoveTo` rejects invalid transitions with **422**. |
| Prescription safety | Only the consulting practitioner can prescribe, and only for IN_PROGRESS/COMPLETED consultations. Finalized prescriptions are immutable. Patients never see drafts. |
| Auth | HS256 JWT with issuer/expiry/signature checks, validated at the gateway **and** again in every service. Role checks use `@PreAuthorize`, and each service also enforces resource ownership. |
| Privacy | No medical data in JWTs or logs. The `AUDIT` log stream records actor, action, entity id and correlation id. Clients only see curated error messages. |
| Resilience | Load-balanced `RestClient` with 2s connect and 5s read timeouts. Actuator readiness/liveness probes. Compose health checks. |

## Tests

```bash
mvn verify
```

Tests run on in-memory H2 in MySQL mode, so no database server is needed to run them.

- `AppointmentServiceTest` covers 24 concurrent bookings of one slot (exactly one succeeds), idempotent retry, patient overlap, cancel-then-rebook, reschedule conflict, lifecycle and invalid transitions, the join window, and access by other users.
- `PrescriptionServiceTest` covers the draft → finalize lifecycle, immutability, draft invisibility to patients, eligibility and ownership.
- `JwtServiceTest` covers tampered, expired, wrong-issuer and wrong-key tokens.

## Deliberately deferred

These are marked with `ponytail:` comments in the code.

- **Schema migrations:** Hibernate `ddl-auto=update` today. Add Flyway before real data exists.
- **Rate limits and lockouts:** in-memory per instance. Move to Redis when the gateway or auth service is replicated.
- **Audit storage:** log-based. Ship it to a central store in production.
- **Database users:** a single user owns all 5 databases. Create per-service users in production.
- **Video:** the consultation room is a real lifecycle with a secure room reference. The live video feed should be wired to the chosen provider (WebRTC/SaaS) using `roomId`.
- **TLS:** terminate HTTPS at the ingress in front of `frontend`.
