# Architecture Requirements Document (ARD)

## Document Metadata

- **Product/Application:** Office Parking Reservations
- **Document ID:** ARD-PARK
- **Version:** TBD (ARC-OQ-001)
- **Status:** Draft
- **Architecture Owner:** TBD (ARC-OQ-001)
- **Contributors:** TBD (ARC-OQ-001)
- **Last Updated:** TBD (ARC-OQ-001)
- **Reference PRD:** `PRD.md` (PRD-PARK)

---

## 1. Architecture Summary

A React client uses a FastAPI application on the company's managed cloud platform. Application-owned PostgreSQL is the system of record for parking inventory, weekday closures, reservations, and pending closure notices. PostgreSQL enforces both booking limits and coordinates booking with cancellation, inventory changes, and office closures. A background worker sends closure emails after commit and retries failed deliveries without undoing cancellations.

The immediate deliverable is an isolated, synthetic-data demo with dummy employee and Facilities accounts. That exception does not change the approved production requirement for company sign-in and current employee verification. The production identity interface, data policies, and operational targets are explicit readiness gates.

## 2. Architecture Drivers

- PRD-FR-001, PRD-FR-002 — Show office-local availability without holding a space; recheck eligibility and assign a specific space at confirmation.
- PRD-FR-003 — Prevent overlapping assignments for a space and enforce one active reservation per employee per calendar date across offices, including under concurrency.
- PRD-FR-004, PRD-FR-005 — Release canceled reservations before the office-local cutoff and expose only the owner's retained history.
- PRD-FR-006, PRD-FR-007 — Let central Facilities manage inventory and close office dates without leaving conflicting active bookings or losing notification work.
- PRD-NFR-001, PRD-NFR-002 — Enforce company identity, role and ownership boundaries, and records-retention policy in production.
- CON-001, CON-002, CON-003 — No fixed launch deadline or budget cap; first production release covers all offices with employee parking, with weekday-only whole-day reservations, company sign-in, and company records retention.

## 3. Architecture Principles

1. Make PostgreSQL commit the authority for confirmed bookings; availability is advisory.
2. Commit business state and required notification work together, but keep external delivery outside booking and closure transactions.
3. Reuse established repository and platform patterns where appropriate.
4. Keep presentation, orchestration, domain, integration, and persistence concerns separated.

## 4. System Context

### 4.1 Actors

- **Current employee** — Checks availability, books, cancels, and views personal reservations.
- **Central Facilities administrator** — Maintains office inventory and manages date closures across offices.
- **Demo employee and Facilities users** — Exercise the same authorization boundaries using synthetic accounts in non-production.
- **Operations and support** — Respond to service, backup, and delivery alerts; accountable teams are TBD (ARC-OQ-011).

### 4.2 External Systems

| ID | System | Purpose | Interface | Owner |
|---|---|---|---|---|
| EXT-001 | Company identity service | Production sign-in, stable employee identity, current employment, and Facilities entitlement | Protocol and claim or directory contract TBD (ARC-OQ-002) | Company identity team (proposed owner) |
| EXT-002 | Company-approved mail service | Send production closure cancellation emails | Provider endpoint, authentication, and delivery feedback contract TBD (ARC-OQ-005) | Company messaging team (proposed owner) |
| EXT-003 | Existing managed cloud platform | Host application, worker, and database resources; provide operational integrations | Company platform interfaces and service selections TBD (ARC-OQ-007) | Company platform team (proposed owner) |

## 5. Technology Stack

| Layer | Technology | Version/Constraint | Rationale |
|---|---|---|---|
| Frontend | React | Use the repository-supported React stack | Standard frontend technology stack for generated applications. |
| Backend | FastAPI | Use the repository-supported FastAPI stack | Standard backend API technology stack for generated applications. |
| Data | Application-owned PostgreSQL | Company-supported major version TBD (ARC-OQ-007) | Provides transactional integrity, uniqueness constraints, and a durable notification outbox. |
| Hosting | Company's existing managed cloud application platform | Isolate non-production and production; use company-standard infrastructure as code and monitoring. Specific services TBD (ARC-OQ-007). | Uses the established hosting and operations environment. |

## 6. Logical Architecture

### 6.1 Components

#### COMP-001 — Employee and Facilities Web Client

- **Responsibility:** Present office/date availability, booking confirmation, active reservations and history, and Facilities inventory and closure actions.
- **Inputs:** User selections, authenticated session state, and API responses.
- **Outputs:** Authenticated API requests and user-facing results.
- **Dependencies:** COMP-002 and COMP-005.
- **Repository Area:** `TBD` (ARC-OQ-001).

#### COMP-002 — Parking Application API

- **Responsibility:** Enforce role and ownership checks, calculate office-local eligibility, and orchestrate allocation, cancellation, history, inventory, and closure operations.
- **Inputs:** API requests, verified principal, server time, office time zone, and current parking state.
- **Outputs:** Availability, committed booking results, filtered history, Facilities results, and persisted closure notification intent.
- **Dependencies:** COMP-003 and COMP-005.
- **Repository Area:** `TBD` (ARC-OQ-001).

#### COMP-003 — PostgreSQL Persistence

- **Responsibility:** Store authoritative parking state and outbox records; enforce uniqueness and transactional ordering.
- **Inputs:** Transactional reads, writes, outbox claims, and policy-authorized retention operations.
- **Outputs:** Committed records, typed constraint outcomes, and durable pending notices.
- **Dependencies:** EXT-003.
- **Repository Area:** `TBD` (ARC-OQ-001).

#### COMP-004 — Closure Notification Worker

- **Responsibility:** Claim pending outbox items, deliver through the approved mail service, record attempts, retry failures, and surface unresolved notices.
- **Inputs:** Committed outbox records and provider results.
- **Outputs:** Closure email submissions, delivery-attempt status, and failure signals.
- **Dependencies:** COMP-003 and EXT-002; non-production uses a synthetic sink (assumption; ARC-OQ-005).
- **Repository Area:** `TBD` (ARC-OQ-001).

#### COMP-005 — Identity and Access Adapter

- **Responsibility:** Establish the principal and expose stable employee identity, current-employee eligibility, and Facilities role to the API.
- **Inputs:** Dummy credentials in the isolated demo; company identity context in production.
- **Outputs:** Authenticated principal or denied sign-in; no user-supplied identity or role is trusted.
- **Dependencies:** EXT-001 in production and environment-scoped secret management for the demo.
- **Repository Area:** `TBD` (ARC-OQ-001).

### 6.2 Data Flow

1. COMP-005 establishes the principal. COMP-001 requests availability from COMP-002, which reads office, closure, and assignment state from COMP-003. A positive result does not reserve inventory.
2. A booking request reaches COMP-002. Within a write transaction it coordinates with other office changes, rechecks local eligibility, selects a space, and attempts the assignment. It sends confirmation only after commit.
3. Cancellation checks owner, state, and office-local cutoff. One commit records the cancellation and releases both booking limits. History reads are owner-scoped and policy-filtered.
4. A Facilities closure commits the blocked date, affected cancellations, and corresponding outbox entries together. COMP-004 claims committed entries and sends notices after commit. Mail failures never reopen the office or restore canceled bookings.

## 7. Architecture Decisions

### ARD-DEC-001 — Application and Hosting Boundaries

- **Status:** Accepted
- **Related Requirements:** PRD-FR-001, PRD-FR-006, PRD-FR-007

**Decision**

Use React and FastAPI on the existing managed cloud platform with application-owned PostgreSQL. Keep parking writes within one transactional application boundary and run notification work in the background.

**Rationale**

The selected stack supports all offices while keeping inventory, reservations, and closures under a single consistency boundary.

**Consequences**

- The application team owns parking schema changes, data integrity, and recovery verification.
- Production and non-production use separate resources and company-standard infrastructure as code, monitoring, and rollback procedures.

**Alternatives Considered**

- Kubernetes or on-premises hosting and a separate enterprise parking record system were not selected; the company managed platform and application-owned PostgreSQL were chosen.

### ARD-DEC-002 — Database-Enforced Reservation Integrity

- **Status:** Accepted
- **Related Requirements:** PRD-FR-001, PRD-FR-002, PRD-FR-003, PRD-FR-004, PRD-FR-006, PRD-FR-007

**Decision**

Use PostgreSQL constraints and transactions as the final arbiter. The proposed implementation (assumption; ARC-OQ-009) uses partial unique indexes over occupying rows for `(space_id, reservation_date)` and `(employee_id, reservation_date)`, with a globally unique space tied to one office. The employee key uses the stored office-local calendar date, even across offices; overlapping instants on different local dates are not an additional employee restriction. Bookings are whole-day only: local start-of-date inclusive to next local start-of-date exclusive, not a fixed 24-hour duration. Preserve the effective reservation boundaries on confirmation (assumption; ARC-OQ-009).

Use a common per-office transaction lock for booking, cancellation, closure, and inventory writes (assumption; ARC-OQ-009). Acquire it before reading or changing write-sensitive office state, and recheck eligibility and state while holding it. The cross-office employee index arbitrates requests at different offices. Reject disabling a space with an active reservation; do not silently revoke its bookings. A closure racing with a booking either wins first and blocks it, or wins second and cancels it in the closure transaction. A same-day cancellation ends the active entitlement immediately; a later assignment may reuse the space without treating canceled history as an active conflict.

**Rationale**

Database enforcement prevents double assignment even when requests reach different API replicas. The common lock closes check-then-write races with office operations; availability never serves as proof of a hold.

**Consequences**

- Office-local calendar calculations must pass midnight and daylight-saving boundary tests. Today through day 14 is inclusive; weekends are excluded as reservation dates, not subtracted from the window. Weekend submission for an eligible weekday remains an assumption (ARC-OQ-004).
- A noncanceled reservation past its end is completed for reads and active-state checks, even if status has not been materialized (assumption; ARC-OQ-009). An old occupying row cannot block a new date and must not block disabling a space after its reservation has ended.
- Repeated same-date requests while a booking is active cannot create or appear to confirm a second booking. Deliberate rebooking after cancellation remains supported; the stale-retry contract is TBD (ARC-OQ-009).
- Per-office serialization can add contention; validate it against peak demand before production.

**Alternatives Considered**

- A single command queue would serialize all offices and introduce a separate availability dependency for booking writes. PostgreSQL transactions and constraints were selected instead.

### ARD-DEC-003 — Transactional Closure Outbox

- **Status:** Accepted
- **Related Requirements:** PRD-FR-007, PRD-NFR-002

**Decision**

Write one durable notice per reservation canceled by a closure in the same transaction as the closure and cancellation. Send it asynchronously via company-approved email. Retry failures and alert on unresolved notices. Use a stable notice ID and safe concurrent claims; pass the ID as a provider idempotency key if supported (assumption; ARC-OQ-005).

**Rationale**

Mail outages must not prevent closures, and a committed cancellation must not lose its delivery intent.

**Consequences**

- Delivery is asynchronous. The employee can see the cancellation even while email is pending.
- A crash after mail acceptance but before recording success can cause a duplicate unless the provider deduplicates. Do not promise exactly-once delivery; confirm retry, bounce handling, and escalation policy in ARC-OQ-005.

**Alternatives Considered**

- Sending once inline risks lost notices or tying cancellations to a mail outage. A separately managed messaging handoff was not selected.

### ARD-DEC-004 — Demo Authentication Isolated From Production Identity

- **Status:** Accepted
- **Related Requirements:** PRD-NFR-001

**Decision**

Use dummy username/password authentication only in the isolated non-production deployment, with separate employee and Facilities accounts and synthetic records. Production requires company sign-in, verified current employment, and Facilities entitlements; provider integration specifics are open.

**Rationale**

The demo can exercise both roles without making dummy credentials a substitute for production identity.

**Consequences**

- Production readiness requires proof that the demo authentication path and fixtures cannot be enabled in production (proposed safeguard; ARC-OQ-003).
- Authorization is enforced by the API in both environments.

**Alternatives Considered**

- Local-only demo hosting was not selected. Using dummy accounts in production would violate PRD-NFR-001.

### ARD-DEC-005 — Production Data and Quality Gates

- **Status:** Accepted
- **Related Requirements:** PRD-FR-005, PRD-FR-006, PRD-FR-007, PRD-NFR-001, PRD-NFR-002

**Decision**

Load verified office and space inventory only; there are no legacy bookings to migrate. Apply existing company policies to employee-linked records. Before production readiness testing, set demand-based performance targets and parking-specific recovery targets, and confirm the company build, lint, coverage, dependency severity, and SBOM standards.

**Rationale**

Production checks must reflect the actual demand, applicable policies, and recovery needs rather than guessed thresholds.

**Consequences**

- Readiness depends on signed-off policies and numerical targets, plus load and restore evidence.

**Alternatives Considered**

- Migrating legacy bookings is unnecessary. Deferring targets until after launch would leave readiness without measurable acceptance criteria.

## 8. API and Integration Architecture

Route names, HTTP status mapping, and the initial URL version are proposed (assumption; ARC-OQ-009). FastAPI's OpenAPI contract is the source for client and contract tests.

### ARD-API-001 — Availability and Booking

- **Type:** REST
- **Operation/Topic:** `GET /v1/offices/{office_id}/availability?date=YYYY-MM-DD`, `POST /v1/reservations`
- **Provider:** COMP-002
- **Consumers:** COMP-001
- **Authentication:** Authenticated eligible employee via COMP-005.
- **Versioning:** Proposed `/v1`.

**Request/Input Contract**

Office ID and office-local date; employee identity comes only from the verified principal. No client-supplied space ID for booking.

**Response/Output Contract**

Availability distinguishes available, fully booked, closed, and ineligible dates; it does not hold a space. Successful creation returns reservation ID, office, date, assigned space, and confirmed status.

**Error Handling**

Return typed validation and conflict errors. Distinguish date closure, inventory exhaustion, and an existing same-date booking. Do not convert a conflict into a new confirmation. On an ambiguous timeout, the client can read its active reservations before retrying; request-key replay behavior is TBD (ARC-OQ-009).

### ARD-API-002 — Employee Reservations and Cancellation

- **Type:** REST
- **Operation/Topic:** `GET /v1/me/reservations`, `POST /v1/me/reservations/{reservation_id}/cancel`
- **Provider:** COMP-002
- **Consumers:** COMP-001
- **Authentication:** Eligible employee via COMP-005; ownership enforced server-side.
- **Versioning:** Proposed `/v1`.

**Request/Input Contract**

Read the verified employee's active reservations or retained history; cancel by reservation ID. The caller cannot select another employee.

**Response/Output Contract**

Return office, date, space, and status for visible records. A successful cancellation returns canceled status only after the release commits.

**Error Handling**

Do not disclose another employee's reservation. Reject cancellation at or after the office-local cutoff. A repeated cancellation cannot release or alter any other reservation, including a later booking for the same date.

### ARD-API-003 — Facilities Inventory and Closures

- **Type:** REST
- **Operation/Topic:** `POST /v1/offices/{office_id}/spaces`, `PATCH /v1/offices/{office_id}/spaces/{space_id}`, `PUT /v1/offices/{office_id}/closures/{date}`
- **Provider:** COMP-002
- **Consumers:** COMP-001, restricted to central Facilities.
- **Authentication:** COMP-005 principal with authorized Facilities role.
- **Versioning:** Proposed `/v1`.

**Request/Input Contract**

Office and space identifiers and bookability for inventory changes; office and local weekday date for a closure.

**Response/Output Contract**

Return committed inventory or closure state. Closure acknowledgment confirms cancellation and persisted notice intent, not email delivery.

**Error Handling**

Reject unauthorized or invalid requests. Reject disabling a booked space while active reservations remain. Repeating the same closure must not create duplicate cancellation notices for those bookings.

### ARD-API-004 — Closure Notice Delivery

- **Type:** Queue (PostgreSQL outbox); external transport TBD (ARC-OQ-005).
- **Operation/Topic:** `closure-cancellation` (proposed internal event name).
- **Provider:** COMP-002 writes the outbox; EXT-002 provides the delivery interface.
- **Consumers:** COMP-004 consumes pending records and submits to EXT-002.
- **Authentication:** Environment-scoped worker database access; approved service authentication TBD (ARC-OQ-005).
- **Versioning:** Versioned outbox payload compatible across application and worker deploys (assumption; ARC-OQ-009).

**Request/Input Contract**

Stable notice ID, reservation reference, recipient or recipient lookup reference, office, and local date. Limit employee-linked content to what is needed for the notice.

**Response/Output Contract**

Record provider acknowledgment or failure and attempt state. Do not equate provider acceptance with arrival in the employee inbox.

**Error Handling**

Retry transient failures, surface terminal or unresolved records, and preserve the durable intent. Provider deduplication and handling for ambiguous acknowledgments and bounces are TBD (ARC-OQ-005).

### ARD-API-005 — Identity Integration

- **Type:** REST (proposed application session interface); upstream sign-in protocol TBD (ARC-OQ-002).
- **Operation/Topic:** `GET /v1/session`; production sign-in and callback operations TBD (ARC-OQ-002).
- **Provider:** COMP-005 integrates with EXT-001 in production.
- **Consumers:** COMP-001 and COMP-002.
- **Authentication:** Environment-specific verified session.
- **Versioning:** Proposed `/v1` for the application interface; upstream version TBD (ARC-OQ-002).

**Request/Input Contract**

Use an environment-issued session or verified identity assertion; obtain stable employee identifier, employment eligibility, and Facilities role from trusted sources.

**Response/Output Contract**

Return the authenticated session and UI capabilities, or a denial. UI capabilities do not authorize API operations.

**Error Handling**

Deny operations when identity, eligibility, or required entitlement cannot be verified. Session lifetime and revocation handling are TBD (ARC-OQ-002).

## 9. Data Architecture

### DATA-001 — Office and Parking Space

- **Purpose:** Identify offices, effective time zones, and uniquely identifiable bookable spaces.
- **System of Record:** Application PostgreSQL; central Facilities owns inventory accuracy.
- **Classification:** Internal (assumption; confirm in ARC-OQ-003).
- **Retention:** TBD under company policy (ARC-OQ-003); preserve historical display references as policy permits.
- **Key Relationships:** Office has many spaces and closures; each space belongs to one office and can appear in many reservations over time.

### DATA-002 — Office Date Closure

- **Purpose:** Block bookings at one office on a local weekday.
- **System of Record:** Application PostgreSQL.
- **Classification:** Internal (assumption; confirm in ARC-OQ-003).
- **Retention:** TBD (ARC-OQ-003).
- **Key Relationships:** Unique by office and local date; may cause cancellations and notices. Reopening rules are TBD (ARC-OQ-011).

### DATA-003 — Reservation

- **Purpose:** Record a specific whole-day space assignment, cancellation, or completed booking.
- **System of Record:** Application PostgreSQL; production employee identity remains authoritative in EXT-001.
- **Classification:** Employee-linked; formal class TBD under company policy (ARC-OQ-003).
- **Retention:** Completed and canceled records follow the applicable retention and visibility schedules; cutoff and disposition TBD (ARC-OQ-003).
- **Key Relationships:** References employee, office, and space; includes local date, effective boundaries under the proposed model, and status or cancellation details. A closure-canceled reservation links to one logical outbox notice.

### DATA-004 — Notification Outbox

- **Purpose:** Preserve closure email intent and attempt state across service or worker failures.
- **System of Record:** Application PostgreSQL for intent and attempt state; approved mail service supplies provider outcomes.
- **Classification:** Employee-linked; formal class TBD (ARC-OQ-003).
- **Retention:** Apply confirmed company policy to pending and terminal records, including content and recipient references (ARC-OQ-003, ARC-OQ-005).
- **Key Relationships:** References the closure-canceled reservation and a stable notice ID; repeated attempts do not create new logical notices.

### Data Migration

- **Required:** No legacy reservation migration. Verified initial inventory is required.
- **Approach:** Central Facilities verifies office time zones and space identifiers for every office with employee parking. Load and reconcile only the verified office and space inventory before enabling production bookings. Import tooling and reconciliation ownership are TBD (ARC-OQ-011).

## 10. Security Architecture

### ARD-SEC-001 — Identity, Ownership, and Role Boundaries

- **Related Requirements:** PRD-NFR-001

The implementation must:

- Require company sign-in and current employee eligibility for production parking access. Authorize every employee reservation read and cancellation by ownership, and every inventory or closure write by central Facilities entitlement.
- Isolate demo credentials, synthetic data, and employee and Facilities test personas from production resources.

The implementation must not:

- Accept demo credentials or seed demo identities in production, trust client-supplied role or employee IDs, or expose another employee's reservation.

### ARD-SEC-002 — Employee-Linked Data and Operational Controls

- **Related Requirements:** PRD-FR-005, PRD-FR-007, PRD-NFR-001, PRD-NFR-002

The implementation must:

- Apply the confirmed company policies for classification, history visibility, retention, and disposition of production reservation and notification data. Verify enforcement before release.
- Limit mail, database, and operational access to each component's responsibilities. Apply company release checks for dependency severity and SBOM.

The implementation must not:

- Put passwords, tokens, mail recipient addresses, or raw employee-linked payloads into general application telemetry, or use real employee data in the demo.

### Security Controls

- **Authentication:** COMP-005 uses environment-scoped authentication. Production identity source, protocol, session, and revocation rules are TBD (ARC-OQ-002). Demo passwords use salted password hashing (proposed; ARC-OQ-003), not plaintext persistence.
- **Authorization:** Verify eligibility, owner, and Facilities role in FastAPI. Separate database and mail permissions by service role (proposed; ARC-OQ-003).
- **Secrets Management:** Use company-approved secret storage and runtime injection; keep credentials out of repository files and client bundles. Service identity and rotation policy TBD (proposed; ARC-OQ-003).
- **Encryption:** Use company-approved TLS for data in transit and platform encryption for database, outbox, and backups at rest; exact configuration and key ownership TBD (proposed; ARC-OQ-003).
- **Audit Logging:** Record attributable inventory and closure changes and security-relevant access events in restricted audit storage; audit fields, access, coverage, and retention TBD (proposed; ARC-OQ-003).
- **Dependency/CVE Scanning:** Use company-standard dependency scanning and block at the company-defined severity threshold; exact policy and how exceptions are approved are TBD (ARC-OQ-008).
- **SBOM:** Required for release under the company standard; format, scope, and evidence location TBD (ARC-OQ-008).

## 11. Reliability, Performance, and Scalability

### ARD-OPS-001 — Booking and Closure Correctness

- **Target:** Zero overlapping active assignments for the same space; zero second active reservations for the same employee and local date. With two employees vying for the last available space, exactly one receives a committed confirmation. No active booking remains for the office and date after a closure commits.
- **Validation Method:** Real PostgreSQL integration tests with simultaneous connections for last-space contention, cross-office duplicate attempts, booking versus closure, booking versus space disable, cancel/rebook, and cutoff boundaries. Verify persisted state and returned outcomes.

### ARD-OPS-002 — Availability and Booking Performance

- **Target:** Availability and confirmation latency percentiles and supported peak concurrent demand are TBD (ARC-OQ-006). Set numeric thresholds and a defined office traffic mix from expected demand before readiness testing.
- **Validation Method:** Load-test the agreed peak mix against representative inventory, including a concentrated burst at one office. Compare measured latency, throughput, and errors with signed-off thresholds; inspect lock waits and query behavior, and verify booking invariants under load.

### ARD-OPS-003 — Database Recovery

- **Target:** Parking-specific recovery time objective and recovery point objective are TBD (ARC-OQ-006); specify both before readiness testing.
- **Validation Method:** Restore to isolated resources from a recoverable backup or point-in-time restore point, measure time until service verification and maximum lost committed interval, and compare both with signed-off targets. Reconcile reservations, closures, and outbox state; exercise safe notice replay before resuming delivery (assumption; ARC-OQ-007).

### ARD-OPS-004 — Closure Notification Reliability

- **Target:** Every committed closure cancellation has one durable logical notice. Delivery-age and unresolved-alert thresholds are TBD (ARC-OQ-005).
- **Validation Method:** Simulate provider outage, worker restart, and ambiguous send acknowledgment; verify cancellations remain committed, notices survive, retries resume, and unresolved notices alert at the agreed threshold. Check normal delivery with the approved test integration.

## 12. Observability

- **Logging:** Use company-standard structured logs. Correlate API requests, transactions, and worker attempts with opaque identifiers; keep audit events in restricted storage (proposed instrumentation; ARC-OQ-007).
- **Metrics:** Track availability and booking latency, traffic, errors, conflict outcomes, database lock waits, and outbox depth, oldest pending age, attempts, and failures. Compare against ARD-OPS-002 and ARD-OPS-004 once targets are set.
- **Tracing:** Correlate FastAPI, database, and worker activity, linking asynchronous sends by notice ID without recording message bodies (proposed; ARC-OQ-007).
- **Alerting:** Alert on unresolved notices, service degradation, and backup or restore readiness failures; ownership and thresholds are TBD (ARC-OQ-005, ARC-OQ-006, ARC-OQ-007, ARC-OQ-011).
- **Sensitive Data Restrictions:** Exclude secrets, addresses, and raw booking or message payloads from general telemetry. Confirm audit and telemetry access and retention with company policy (ARC-OQ-003).

## 13. Deployment Architecture

- **Environments:** Isolated non-production demo with separate resources, synthetic data, and dummy accounts; separate production resources with company identity and approved mail. Additional environment tiers are TBD (ARC-OQ-007).
- **Deployment Model:** Deploy React, FastAPI, the notification worker, and application-owned PostgreSQL on the company's managed platform. Service topology and supported database configuration are TBD (ARC-OQ-007).
- **Configuration Management:** Scope credentials, connection settings, identity settings, mail settings, and seed controls by environment. Prohibit demo-mode startup in production (proposed safeguard; ARC-OQ-003).
- **Rollback:** Test restoration of a previous compatible application and worker release. Use backward-compatible schema changes where practical; plan a forward repair or explicitly approved recovery when database changes cannot be reversed safely (proposed; ARC-OQ-007). Verify booking writes, closure processing, and pending notices after rollback.
- **Infrastructure as Code:** Use the company standard for provisioning and monitoring; exact tool, modules, and ownership are TBD (ARC-OQ-007).

## 14. Testing Architecture

Required test levels:

- **Unit tests:** Inclusive booking window, weekends, office-local midnight and daylight-saving transitions, status, and cancellation cutoff.
- **Integration tests:** Real PostgreSQL transaction and constraint behavior, closure and outbox atomicity, inventory disable with existing bookings, outbox recovery, and retention filtering and disposition once policy is confirmed.
- **Contract tests:** React/FastAPI request, result, and error contracts; production identity and mail provider behavior once interfaces are confirmed.
- **End-to-end tests:** Employee availability, booking, cancellation, and history; Facilities inventory and closure; notice delivery into a synthetic sink or approved test destination; no demo identity or fixture in production configuration.
- **Security tests:** Signed-out and ineligible users, cross-user reservation access, Facilities role enforcement, environment isolation, secret exposure checks, and production release scans.
- **Performance tests:** ARD-OPS-002 load scenarios; execute restore and mail fault exercises for ARD-OPS-003 and ARD-OPS-004.

Minimum quality expectations:

- **Coverage Threshold:** Company standard; exact threshold and scope TBD (ARC-OQ-008).
- **Blocking Security Severity:** Company dependency severity policy; exact levels and exception rules TBD (ARC-OQ-008).
- **Required Build/Lint Checks:** Company-standard frontend and backend build and lint checks, required test evidence, and SBOM; exact commands, artifacts, and evidence TBD (ARC-OQ-008).

## 15. Architecture Constraints

- ARC-CON-001 — The implementation must follow the mandated technology stack in Section 5: React for the frontend and FastAPI for the backend.
- ARC-CON-002 — Use the company's managed cloud platform and application-owned PostgreSQL, with separate non-production and production resources, company-standard infrastructure as code and monitoring, and tested rollback.
- ARC-CON-003 — Production requires company sign-in, current employee verification, and Facilities authorization. Dummy credentials and synthetic data are limited to the isolated demo.
- ARC-CON-004 — Follow company classification, retention, history visibility, and disposition policies for production employee-linked data, including reservation and notice records. Confirm applicable rules before release.
- ARC-CON-005 — First production release covers all offices with employee parking. Reservations are whole-day only; weekends are not reservable. One active booking per employee per stored local date applies across offices. No fixed launch deadline or budget cap has been set.
- ARC-CON-006 — Closure notices use company-approved email, with durable pending intent, retries, and alerts for unresolved notices.
- ARC-CON-007 — Confirm company quality gates and measurable performance and recovery targets before production readiness testing. Validate by test and restore evidence, not platform defaults alone.

## 16. Risks and Trade-offs

| ID | Risk/Trade-off | Impact | Mitigation |
|---|---|---|---|
| ARC-RISK-001 | Per-office write serialization at a busy location | Lock waits can delay confirmation or Facilities operations | Keep transactions short and exclude external calls; validate peak hot-office demand before launch. |
| ARC-RISK-002 | Provider outage or ambiguous mail acknowledgment | Employees may not receive timely notice; retries can duplicate mail | Durable outbox, stable notice ID, alerts and support follow-up; verify provider deduplication and bounce handling. |
| ARC-RISK-003 | Demo configuration reaches production or company identity is not ready | Unauthorized access or blocked production launch | Isolate environments, verify fail-closed production configuration, and gate release on identity contract and end-to-end checks. |
| ARC-RISK-004 | Incorrect space inventory or office time zone | Confirmations may reserve unusable spaces or wrong date boundaries | Reconcile initial inventory with central Facilities and test local-date boundaries and daylight-saving behavior. |
| ARC-RISK-005 | Unconfirmed retention policy or restore procedure | Data may be shown too long, disposed of incorrectly, or restored without appropriate controls | Confirm policy, test both sides of the cutoff, and validate restore and reapplication of policy as applicable. |
| ARC-RISK-006 | Facilities cannot disable a booked but unusable space immediately | Employees may retain bookings for a space Facilities cannot provide | Show the blocking reason and agree a support procedure for resolving bookings without silently revoking them (ARC-OQ-011). |

## 17. Open Architecture Questions

Proposed owners are roles, not confirmed assignments. Dates have not been set; milestones below indicate when each decision is needed.

| ID | Question | Owner | Status | Decision/Due Date |
|---|---|---|---|---|
| ARC-OQ-001 | Confirm document version, architecture owner, contributors, last-updated date, repository paths, and named approvers and approval dates. | Solution Architecture | Open | TBD; before architecture sign-off |
| ARC-OQ-002 | Confirm production sign-in protocol, service owner, stable employee ID, employment and Facilities entitlement sources, revocation and session policy, and integration contract. Demo accounts are not a production option. | Company Identity and Security | Open | TBD; before production identity implementation and verification |
| ARC-OQ-003 | Confirm classification, retention cutoffs, visibility, disposition, and backup treatment for inventory, closures, employee-linked records, audit, and telemetry. Confirm proposed secret, encryption, audit, and demo isolation controls. | Security and Records Management | Open | TBD; before production readiness testing |
| ARC-OQ-004 | Confirm whether bookings for eligible weekdays may be submitted on Saturday or Sunday and ratify the office-local basis for booking-window calculations. The design assumes both. | Product Owner and Central Facilities | Open | TBD; before booking boundary acceptance |
| ARC-OQ-005 | Confirm mail provider interface and owner, recipient resolution, deduplication, delivery feedback, retry and alert timing, escalation, and the proposed synthetic non-production sink. | Messaging and Operations | Open | TBD; before mail contract and readiness tests |
| ARC-OQ-006 | Set expected traffic mix, peak demand, performance thresholds and error budget for the tested workload, and parking-specific recovery time and data-loss objectives. | Engineering, Product, and Platform Operations | Open | TBD; before production readiness testing |
| ARC-OQ-007 | Confirm platform services, PostgreSQL major version, environment tiers, observability, IaC modules, backup and restore configuration, and rollback and notice replay runbooks. | Platform Engineering and Operations | Open | TBD; before production deployment and restore rehearsal |
| ARC-OQ-008 | Confirm company coverage threshold, blocking dependency severities and exception policy, required build/lint checks, and SBOM format and evidence scope. | Engineering Quality and Security | Open | TBD; before production readiness testing |
| ARC-OQ-009 | Validate proposed office lock, keys, reservation boundary persistence and completion model, API paths and error contract, outbox schema compatibility, and stale-request replay behavior. | Engineering Lead and Database Engineering | Open | TBD; before interface and persistence specifications are finalized |
| ARC-OQ-010 | Assign measurement ownership and survey timing for the pre- and post-launch KPI. No application telemetry is assumed to substitute for the surveys. | Product Owner | Open | TBD; establish baseline before launch |
| ARC-OQ-011 | Confirm inventory load and reconciliation procedure, support and alert ownership, launch communications, whether Facilities may reopen a closure, and how to resolve bookings on a space that cannot be disabled while booked. | Central Facilities, Product, and Operations | Open | TBD; before operational handoff |

## 18. Feature Mapping

| Feature | Relevant Components | Decision IDs | Interface IDs | Security IDs |
|---|---|---|---|---|
| FEAT-001 — Availability and Booking | COMP-001, COMP-002, COMP-003, COMP-005 | ARD-DEC-001, ARD-DEC-002, ARD-DEC-004 | ARD-API-001, ARD-API-005 | ARD-SEC-001, ARD-SEC-002 |
| FEAT-002 — Cancellation and History | COMP-001, COMP-002, COMP-003, COMP-005 | ARD-DEC-002, ARD-DEC-004, ARD-DEC-005 | ARD-API-002, ARD-API-005 | ARD-SEC-001, ARD-SEC-002 |
| FEAT-003 — Facilities Administration | COMP-001, COMP-002, COMP-003, COMP-004, COMP-005 | ARD-DEC-001, ARD-DEC-002, ARD-DEC-003, ARD-DEC-004, ARD-DEC-005 | ARD-API-003, ARD-API-004, ARD-API-005 | ARD-SEC-001, ARD-SEC-002 |

## 19. Approval

| Role | Name | Decision | Date |
|---|---|---|---|
| Solution Architect | TBD (ARC-OQ-001) | Pending | TBD (ARC-OQ-001) |
| Security Reviewer | TBD (ARC-OQ-001) | Pending | TBD (ARC-OQ-001) |
| Engineering Lead | TBD (ARC-OQ-001) | Pending | TBD (ARC-OQ-001) |