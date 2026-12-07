# Product Requirements Document (PRD)

## Document Metadata

- **Product/Application:** Office Parking Reservations
- **Document ID:** PRD-PARK
- **Version:** TBD
- **Status:** Draft
- **Owner:** TBD
- **Contributors:** TBD
- **Last Updated:** TBD

---

## 1. Executive Summary

Current employees at a mid-market technology company can check parking availability and reserve a whole-day space before traveling to any office with employee parking. The system assigns a specific space at confirmation, prevents double booking, and lets employees cancel and review their booking history.

Central Facilities manages parking inventory and weekday closures across all offices. Closing a date automatically cancels affected reservations and notifies employees so they do not travel expecting a space.

## 2. Problem Statement

Employees report arriving at the office without knowing whether parking will be available. Those reports are anecdotal; there is no quantified baseline yet. A pre-launch survey will establish how often employees experience this uncertainty.

## 3. Product Vision

Before leaving for the office, employees can know whether parking is available and, once booked, which space is theirs. A confirmed reservation is reliable: no other employee can hold the same space for an overlapping time.

## 4. Goals and Success Measures

### 4.1 Goals

- Reduce uncertainty about parking before employees travel to the office.
- Give employees a reliable, self-service way to reserve and release a space.
- Prevent conflicting space assignments and duplicate employee reservations.

### 4.2 Success Measures

| ID | Measure | Baseline | Target | Measurement Method |
|---|---|---:|---:|---|
| KPI-001 | Share of surveyed employees who report arriving at the office unsure whether parking will be available | TBD — establish via pre-launch survey (OQ-001) | 10% relative reduction from baseline | Compare pre-launch and post-launch surveys using the same question and comparable employee populations. The target is met when the post-launch share is at most 90% of the baseline share. |

## 5. Scope

### 5.1 In Scope

- All offices with employee parking; access for current employees through company sign-in.
- Office- and date-specific availability, whole-day booking with automatic space assignment, cancellation, duplicate-booking prevention, and personal booking history.
- Central Facilities management of bookable spaces and weekday closures, including automatic cancellation and employee notification when a closure affects an existing booking.

### 5.2 Out of Scope

- Partial-day reservations, Saturday or Sunday reservations, and employee selection of individual spaces.
- Guest and other non-employee reservations.

## 6. Personas and Users

### PERSONA-001 — Employee

- **Description:** A current employee planning to park at an office.
- **Primary Need:** Know before traveling whether parking is available and which space is assigned after booking.
- **Key Pain Point:** Arriving without knowing whether there will be a space.

### PERSONA-002 — Central Facilities Administrator

- **Description:** A member of the central Facilities team who manages parking inventory and closures across offices.
- **Primary Need:** Keep bookable inventory and office closure dates accurate.
- **Key Pain Point:** When a weekday closes after bookings are made, affected employees must learn that they no longer have a reservation.

## 7. Assumptions and Dependencies

### Assumptions

- ASM-001 — The selected office’s local calendar governs the booking window, weekday eligibility, and reservation boundaries (assumption). A window of today through 14 calendar days ahead is inclusive; weekends are excluded as reservation dates, not removed from the day count.
- ASM-002 — Weekend restrictions apply to the dates employees reserve, not to when they submit a request for an eligible weekday (assumption; OQ-002).

### Dependencies

- DEP-001 — Company sign-in and a means to verify current employee status and central Facilities permissions.
- DEP-002 — Verified parking inventory and local time zones for every office with employee parking.
- DEP-003 — The applicable company records-retention policy and a channel for notifying employees of closure cancellations (OQ-003 and OQ-004).

## 8. Functional Requirements

### PRD-FR-001 — Check Parking Availability

- **Priority:** Must
- **Feature:** FEAT-001
- **Persona:** PERSONA-001

**Requirement**

The system shall show whether parking can be booked at a selected office for a selected date. Eligible dates are open weekdays from today through 14 calendar days ahead, inclusive, using the selected office’s local calendar. An availability result does not hold a space.

**Business Rationale**

Employees need to know before traveling whether they can reserve parking, and whether an unavailable date is fully booked or closed.

**Acceptance Criteria**

1. For an open, eligible weekday with an unassigned bookable space, the employee sees that parking is available. If all bookable spaces are assigned, the employee sees that parking is fully booked.
2. An eligible weekday exactly 14 calendar days ahead is bookable if space exists. A past date, a date 15 calendar days ahead, a Saturday or Sunday, or a Facilities-blocked weekday is not bookable even if spaces are unassigned.

---

### PRD-FR-002 — Book and Assign a Space

- **Priority:** Must
- **Feature:** FEAT-001
- **Persona:** PERSONA-001

**Requirement**

The system shall recheck date eligibility and inventory at confirmation, assign a specific available space automatically, and show the office, reserved date, and assigned space. A whole-day reservation covers the interval from the start of the office-local date up to, but not including, the start of the next local date.

**Acceptance Criteria**

1. A successful booking confirms one uniquely identifiable space at the selected office for the selected date, without asking the employee to choose a space.
2. If the last space is no longer available at confirmation, the employee receives an unavailable result and no reservation is created for that request. If the date was closed in the meantime, the employee receives a closure result and no reservation is created.

### PRD-FR-003 — Prevent Conflicting Reservations

- **Priority:** Must
- **Feature:** FEAT-001
- **Persona:** PERSONA-001

**Requirement**

The system shall never assign a parking space to two employees for overlapping times and shall allow an employee at most one active reservation for the same calendar date across all offices. These rules apply at confirmation, including to concurrent and repeated requests. For the cross-office limit, the date is the local reservation date stored with each booking (assumption; OQ-005).

**Acceptance Criteria**

1. When two employees simultaneously attempt to book the last available space for the same office and date, exactly one receives a confirmed reservation; the other receives an unavailable result.
2. When the same employee submits concurrent or repeated requests for the same date, including at different offices with available spaces, no more than one active reservation exists. A blocked second booking is not presented as a new confirmation.
3. Two employees can reserve the same space on consecutive eligible dates because the whole-day reservation intervals do not overlap.

### PRD-FR-004 — Cancel a Reservation

- **Priority:** Must
- **Feature:** FEAT-002
- **Persona:** PERSONA-001

**Requirement**

The system shall let an employee cancel their own active reservation before the reserved date ends in the office’s local time. A successful cancellation releases the space and the employee’s same-date booking limit. The space becomes available again if it is still bookable and the date remains eligible and open.

**Acceptance Criteria**

1. An employee who cancels an active booking on an eligible date before local midnight sees it marked canceled. Another employee can then book the released space, and the original employee can make a new booking for that date if space is available.
2. At or after the start of the next local date, a cancellation attempt is rejected and the completed booking is unchanged.

### PRD-FR-005 — View Booking History

- **Priority:** Must
- **Feature:** FEAT-002
- **Persona:** PERSONA-001

**Requirement**

The system shall let employees view their own completed and canceled reservations for the period allowed by the applicable company records-retention policy.

**Acceptance Criteria**

1. For retained records, an employee sees the office, date, assigned space, and status for completed and canceled bookings, including bookings canceled by an office closure.
2. Records outside the policy’s permitted visibility window are not shown. The test uses the retention rule confirmed in OQ-003.

### PRD-FR-006 — Manage Parking Inventory

- **Priority:** Must
- **Feature:** FEAT-003
- **Persona:** PERSONA-002

**Requirement**

The system shall let central Facilities maintain which identifiable parking spaces are bookable at each office. Rules for inventory changes that affect existing bookings are open (OQ-006).

**Acceptance Criteria**

1. After central Facilities adds a bookable space at one office, that space can be assigned on eligible dates at that office but not at another office.
2. When central Facilities marks a space with no active reservations unbookable, the space is excluded from subsequent availability and assignments.

### PRD-FR-007 — Close an Office Date

- **Priority:** Must
- **Feature:** FEAT-003
- **Persona:** PERSONA-002

**Requirement**

The system shall let central Facilities block a specific weekday at a selected office, prevent new bookings for that office and date, automatically cancel affected active reservations, and notify affected employees.

**Acceptance Criteria**

1. After a weekday closure takes effect, a new booking for that office and date is rejected even if a space is free. Bookings for other offices and dates are unchanged.
2. Each affected active booking appears as canceled in the employee’s records, and the employee receives a notification identifying the office and date under normal delivery conditions. The cancellation no longer prevents the employee from booking another open office for the same date.
3. If a booking races with a closure, either the booking is rejected or it is included in the closure cancellations and the employee is notified. No active booking remains for the closed office and date after closure processing.

## 9. Non-Functional Requirements

### PRD-NFR-001 — Access Control

- **Category:** Security
- **Priority:** Must

**Requirement**

The system shall require company sign-in and current employee status for employee parking access, restrict employee reservation details and cancellation to the reservation owner, and restrict inventory and closure actions to authorized central Facilities users.

**Acceptance Criteria**

1. Signed-out users and accounts that are no longer current employees cannot book, cancel, or view booking history, including through direct requests.
2. An employee cannot view or cancel another employee’s reservation by substituting its identifier. An employee without central Facilities authorization cannot change inventory or block a date.

### PRD-NFR-002 — Booking Record Retention

- **Category:** Compliance
- **Priority:** Must

**Requirement**

The system shall handle completed and canceled booking records in accordance with the applicable company records-retention policy (OQ-003).

**Acceptance Criteria**

1. Test records on both sides of the confirmed retention cutoff are retained, made visible, or disposed of as the policy requires; employee-facing history and stored records are verified against that policy before release.

## 10. User Journeys

### JOURNEY-001 — Reserve Parking Before Traveling

1. An employee signs in, selects an office and date, and checks availability.
2. The employee requests an available date. The system rechecks eligibility, inventory, and conflicts before confirming an assigned space.
3. If the employee’s plans change, they cancel before the office-local cutoff. The space is released and the cancellation appears in history.

**Related Requirements:** PRD-FR-001, PRD-FR-002, PRD-FR-003, PRD-FR-004, PRD-FR-005, PRD-NFR-001

### JOURNEY-002 — Close an Office Date After Bookings Exist

1. An authorized central Facilities administrator blocks a weekday for an office.
2. The system stops new bookings for that office and date and cancels affected active reservations.
3. Affected employees receive a notice and can check availability at another office.

**Related Requirements:** PRD-FR-001, PRD-FR-003, PRD-FR-007, PRD-NFR-001

## 11. Feature Breakdown

### FEAT-001 — Availability and Booking

- **Summary:** Show bookable dates, assign spaces automatically, and prevent conflicting reservations.
- **Priority:** Must
- **Related Requirements:** PRD-FR-001, PRD-FR-002, PRD-FR-003, PRD-NFR-001
- **Expected Spec File:** `specs/FEAT-001-availability-and-booking.spec.md`

### FEAT-002 — Cancellation and History

- **Summary:** Let employees release their reservations and review retained booking records.
- **Priority:** Must
- **Related Requirements:** PRD-FR-004, PRD-FR-005, PRD-NFR-001, PRD-NFR-002
- **Expected Spec File:** `specs/FEAT-002-cancellation-and-history.spec.md`

### FEAT-003 — Facilities Administration

- **Summary:** Manage office parking inventory and weekday closures, and notify employees whose bookings are canceled by a closure.
- **Priority:** Must
- **Related Requirements:** PRD-FR-006, PRD-FR-007, PRD-NFR-001
- **Expected Spec File:** `specs/FEAT-003-facilities-administration.spec.md`

## 12. Constraints

- CON-001 — No fixed launch deadline or budget cap has been set.
- CON-002 — The first release includes all offices with employee parking. Reservations are whole-day only, and Saturdays and Sundays are not reservable.
- CON-003 — Employee access uses company sign-in, and booking records follow the applicable company records-retention policy.

## 13. Risks

| ID | Risk | Impact | Likelihood | Mitigation |
|---|---|---|---|---|
| RISK-001 | Incorrect inventory produces confirmations for spaces that cannot be used | High | Medium (assumption) | Have central Facilities verify space identifiers and bookability at every office before launch. |
| RISK-002 | A closure notification fails and an employee travels expecting parking | High | Medium (assumption) | Show the cancellation in booking records and settle how delivery failures are handled before release (OQ-004). |
| RISK-003 | Concurrent requests produce conflicting confirmations | High | Medium (assumption) | Enforce both booking rules at confirmation and verify them with simultaneous request tests. |

## 14. Open Questions

| ID | Question | Owner | Status | Decision/Due Date |
|---|---|---|---|---|
| OQ-001 | What is the baseline survey result, and when will the comparable post-launch survey run? | TBD | Open | TBD |
| OQ-002 | Can employees submit bookings for eligible weekdays on Saturdays and Sundays, and is the selected office’s local calendar the intended basis for the booking window? | TBD | Open | TBD |
| OQ-003 | Which company retention policy applies, and what cutoff and disposition rules govern completed and canceled bookings? | TBD | Open | TBD |
| OQ-004 | Which channel delivers closure notices, and how should failed deliveries be handled? | TBD | Open | TBD |
| OQ-005 | For offices in different time zones, should the employee limit use the stored local date as assumed, and should overlapping reservations on different local dates also be prohibited? | TBD | Open | TBD |
| OQ-006 | What happens to existing bookings if central Facilities removes or disables an assigned space? | TBD | Open | TBD |
| OQ-007 | How will initial inventory be loaded, and do any existing reservations need to be migrated? | TBD | Open | TBD |
| OQ-008 | Who owns employee and Facilities support at launch, and what launch communications are needed? | TBD | Open | TBD |

## 15. Release and Rollout Considerations

- **Target Release:** First release; no fixed launch date.
- **Rollout Approach:** Include all offices with employee parking. Before enabling reservations, verify office inventory and local time zones, company sign-in, closure notifications, and conflict prevention.
- **Migration Considerations:** Prepare verified starting inventory for each office. Confirm the load method and whether existing reservations must carry over (OQ-007).
- **Training/Support Considerations:** Explain booking windows, assigned spaces, and cancellations to employees; brief central Facilities on inventory and closures. Confirm support ownership and launch communications (OQ-008).

## 16. Definition of Product Success

The product is successful when:

- The share of employees who report arriving unsure about parking falls by at least 10% relative to the pre-launch baseline.
- All Must-priority requirements are accepted, including concurrent booking and closure cases.
- Required quality, security, and compliance outcomes are evidenced before release.

## 17. Approval

| Role | Name | Decision | Date |
|---|---|---|---|
| Product Owner | TBD | Pending | TBD |
| Business Sponsor | TBD | Pending | TBD |