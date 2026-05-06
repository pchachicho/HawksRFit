# TESTING.md

## Team Member 1 - Team Member 1

### User Story Under Test

**Issue #40** — *US: Easy-to-use login and registration interface*

**Acceptance Criteria:**
- If a first-time user visits the login or registration page, all fields/buttons/instructions are clearly labeled and allow successful completion without external help.
- If users cannot determine how to complete login/registration, usability testing identifies confusion or failed task completion.

### Test Cases

| Field | Details |
|---|---|
| **TC-01** | Register with a non-UNCW email and verify validation error |
| Preconditions | Deployed API is reachable |
| Steps to reproduce / input | 1. `POST https://hawksrfit.tech/api/auth/register`<br>2. Use payload with email `qa-invalid@example.com` |
| Expected result | API rejects registration and returns a clear error that email must end in `@uncw.edu` |
| Actual result | `400` with `{"error":"Email must end in @uncw.edu."}` |
| **Pass / Fail** | **Pass** |

| Field | Details |
|---|---|
| **TC-02** | Register with empty required fields and verify validation error |
| Preconditions | Deployed API is reachable |
| Steps to reproduce / input | 1. `POST /api/auth/register`<br>2. Payload with empty `firstName/lastName/email/password/confirmPassword` |
| Expected result | API rejects registration and returns a clear error for missing required fields |
| Actual result | `400` with `{"error":"First name is required."}` |
| **Pass / Fail** | **Pass** |

| Field | Details |
|---|---|
| **TC-03** | Register with a valid `@uncw.edu` email but observe production email delivery behavior |
| Preconditions | Deployed API is reachable |
| Steps to reproduce / input | 1. `POST /api/auth/register`<br>2. Payload:<br>```json<br>{<br>  "firstName":"QA",<br>  "lastName":"User",<br>  "email":"qa1778035708@uncw.edu",<br>  "password":"StrongPass!123",<br>  "confirmPassword":"StrongPass!123"<br>}<br>``` |
| Expected result | Registration proceeds successfully or returns a safe, user-facing JSON error (no leaked stack trace) |
| Actual result | `500 Internal Server Error` with exposed SMTP/nodemailer stack trace indicating the email address is not verified in SES |
| **Pass / Fail** | **Fail** — [BUG #200](https://github.com/UNCW-CSC-450/450project-team-3/issues/200) |

| Field | Details |
|---|---|
| **TC-04** *(negative)* | Password reset with invalid token should not mis-validate the password fields |
| Preconditions | Deployed API is reachable |
| Steps to reproduce / input | 1. `POST /api/auth/reset-password`<br>2. Payload:<br>```json<br>{<br>  "token":"badtoken",<br>  "newPassword":"NewStrong!123",<br>  "confirmPassword":"NewStrong!123"<br>}<br>``` |
| Expected result | Token-related error for invalid/expired token (while accepting the password fields you provided) |
| Actual result | `400` with `{"error":"Password is required."}` |
| **Pass / Fail** | **Fail** — [BUG #199](https://github.com/UNCW-CSC-450/450project-team-3/issues/199) |

| Field | Details |
|---|---|
| **TC-05** | Forgot password for an unknown UNCW user should still succeed generically |
| Preconditions | Deployed API is reachable |
| Steps to reproduce / input | 1. `POST /api/auth/forgot-password`<br>2. Payload: `{"email":"nouser@uncw.edu"}` |
| Expected result | API returns generic success (prevents user enumeration) |
| Actual result | `200` with `{"success":true}` |
| **Pass / Fail** | **Pass** |

| Field | Details |
|---|---|
| **TC-06** *(negative)* | Login with missing email/password should return a validation error |
| Preconditions | Deployed API is reachable |
| Steps to reproduce / input | 1. `POST /api/auth/login`<br>2. Payload: `{"email":"","password":""}` |
| Expected result | API returns a clear validation error for required fields |
| Actual result | `400` with `{"error":"UNCW email is required."}` |
| **Pass / Fail** | **Pass** |

---

## Team Member 2 - Team Member 2

### User Story Under Test

**Issue #163** — *US: Browse recreation events by week with expand/collapse*

**Acceptance Criteria:**
- Rec Updates shows a full 7-day week view.
- Users can navigate previous/next week across month boundaries.
- Each day initially shows only the first few events.
- Each day supports Show more / Show less to expand/collapse remaining events.
- Home Rec Updates widget reflects the same live event source.

### Test Cases

| Field | Details |
|---|---|
| **TC-07** | Load events for current week (`weekOffset=0`) |
| Preconditions | Deployed API is reachable |
| Steps to reproduce / input | 1. `GET /api/rec-events?weekOffset=0` |
| Expected result | `200` with JSON containing week metadata (`weekStart/weekEnd`) and an `events[]` list |
| Actual result | `200` with `{"events":[...], "stale":false, "weekStart":..., "weekEnd":..., "sourceUrl":...}` |
| **Pass / Fail** | **Pass** |

| Field | Details |
|---|---|
| **TC-08** *(negative/edge)* | Invalid weekOffset should be rejected with a clear validation error |
| Preconditions | Deployed API is reachable |
| Steps to reproduce / input | 1. `GET /api/rec-events?weekOffset=abc` |
| Expected result | `400` with message that `weekOffset` must be a valid integer |
| Actual result | `400` with `{"error":"weekOffset must be a valid integer."}` |
| **Pass / Fail** | **Pass** |

| Field | Details |
|---|---|
| **TC-09** *(edge)* | Load events for a past week (`weekOffset=-1`) |
| Preconditions | Deployed API is reachable |
| Steps to reproduce / input | 1. `GET /api/rec-events?weekOffset=-1` |
| Expected result | `200` with week metadata and `events[]` list for that week |
| Actual result | `200` with JSON including `events[]`, `stale:false`, `weekStart/weekEnd` |
| **Pass / Fail** | **Pass** |

| Field | Details |
|---|---|
| **TC-10** *(edge)* | Future week (`weekOffset=5`) should load successfully even if events are empty |
| Preconditions | Deployed API is reachable |
| Steps to reproduce / input | 1. `GET /api/rec-events?weekOffset=5` |
| Expected result | `200` and a valid week range; `events[]` may be empty |
| Actual result | `200` with `"events":[]` and valid `weekStart/weekEnd` |
| **Pass / Fail** | **Pass** |

---

## Team Member 3 - Team Member 3

### User Story Under Test

**Issue #7** — *US: View Live Rec Data on Home Page*

**Acceptance Criteria:**
- If the user loads the home page and the data source is available, the system displays updated data pulled from the external data source.
- If the external data source is unavailable or returns an error, the system displays a placeholder message instead of the live data.

### Test Cases

| Field | Details |
|---|---|
| **TC-11** | Fetch live facility counts |
| Preconditions | Deployed API is reachable |
| Steps to reproduce / input | 1. `GET /api/facility-counts` |
| Expected result | `200` with an array of facility count records and fields for location/capacity/count |
| Actual result | `200` with a JSON array of facility objects (e.g., `LocationName`, `TotalCapacity`, `LastCount`, `IsClosed`) |
| **Pass / Fail** | **Pass** |

| Field | Details |
|---|---|
| **TC-12** | Validate response includes last-updated and closure state |
| Preconditions | Deployed API is reachable |
| Steps to reproduce / input | 1. `GET /api/facility-counts`<br>2. Inspect at least one returned facility object |
| Expected result | Facility objects include `LastUpdated`/`LastUpdatedDateAndTime` and `IsClosed` |
| Actual result | Facility objects included `LastUpdatedDateAndTime` and `IsClosed` |
| **Pass / Fail** | **Pass** |

| Field | Details |
|---|---|
| **TC-13** *(negative/edge)* | Wrong HTTP method should not return live data |
| Preconditions | Deployed API is reachable |
| Steps to reproduce / input | 1. `POST /api/facility-counts` |
| Expected result | Request rejected (non-200) |
| Actual result | `404` HTML response: `Cannot POST /api/facility-counts` |
| **Pass / Fail** | **Pass** |

---

## Team Member 4 - Team Member 4

### User Story Under Test

**Issue #5** — *US: Passoword Confirmation*

**Acceptance Criteria:**
- If the password meets requirements and matches the confirmation field, the password is accepted and account creation continues.
- If the password does not meet requirements or does not match confirmation, validation errors are displayed and account creation is prevented.

### Test Cases

| Field | Details |
|---|---|
| **TC-14** | Register with mismatched password and confirmPassword |
| Preconditions | Deployed API is reachable |
| Steps to reproduce / input | 1. `POST /api/auth/register`<br>2. Use `password="StrongPass!123"` and `confirmPassword="WrongPass!123"` |
| Expected result | API rejects and returns a validation error that passwords do not match |
| Actual result | `400` with `{"error":"Passwords do not match."}` |
| **Pass / Fail** | **Pass** |

| Field | Details |
|---|---|
| **TC-15** *(negative/edge)* | Register with password too short |
| Preconditions | Deployed API is reachable |
| Steps to reproduce / input | 1. `POST /api/auth/register`<br>2. Use password/confirmPassword = `"Short1!"` |
| Expected result | API rejects with password length validation error |
| Actual result | `400` with `{"error":"Password must be at least 12 characters long."}` |
| **Pass / Fail** | **Pass** |

| Field | Details |
|---|---|
| **TC-16** *(negative/edge)* | Register with password missing special character |
| Preconditions | Deployed API is reachable |
| Steps to reproduce / input | 1. `POST /api/auth/register`<br>2. Use password/confirmPassword = `"NoSpecialChar123"` |
| Expected result | API rejects with “special character” requirement |
| Actual result | `400` with `{"error":"Password must include at least one special character."}` |
| **Pass / Fail** | **Pass** |

| Field | Details |
|---|---|
| **TC-17** *(negative/edge)* | Register with password missing a number |
| Preconditions | Deployed API is reachable |
| Steps to reproduce / input | 1. `POST /api/auth/register`<br>2. Use password/confirmPassword = `"NoNumber!@#$%^&*"` |
| Expected result | API rejects with “number” requirement |
| Actual result | `400` with `{"error":"Password must include at least one number."}` |
| **Pass / Fail** | **Pass** |

---

## Team Member 5 - Team Member 5

### User Story Under Test

**Issue #40** — *US: Easy-to-use login and registration interface*

**Acceptance Criteria:**
- If a first-time user visits the login or registration page, all fields/buttons/instructions are clearly labeled and allow successful completion without external help.
- If users cannot determine how to complete login/registration, usability testing identifies confusion or failed task completion.

### Test Cases

| Field | Details |
|---|---|
| **TC-18** *(negative)* | Forgot password with empty email should fail validation |
| Preconditions | Deployed API is reachable |
| Steps to reproduce / input | 1. `POST /api/auth/forgot-password`<br>2. Payload: `{"email":""}` |
| Expected result | API returns a clear validation error |
| Actual result | `400` with `{"error":"UNCW email is required."}` |
| **Pass / Fail** | **Pass** |

| Field | Details |
|---|---|
| **TC-19** *(negative/edge)* | Reset password with invalid token and confirmPassword mismatch still validates password field handling consistently |
| Preconditions | Deployed API is reachable |
| Steps to reproduce / input | 1. `POST /api/auth/reset-password`<br>2. Payload with invalid token:<br>```json<br>{<br>  "token":"badtoken",<br>  "newPassword":"NewStrong!123",<br>  "confirmPassword":"WrongStrong!123"<br>}<br>``` |
| Expected result | Token-related error (or password mismatch validation), not a “Password is required” error when `newPassword` is present |
| Actual result | `400` with `{"error":"Password is required."}` |
| **Pass / Fail** | **Fail** — [BUG #199](https://github.com/UNCW-CSC-450/450project-team-3/issues/199) |

---

## Summary
- Total test cases executed: **19**
- Passed: **17**
- Failed: **2**
- Bug issues filed/linked in results:
  - [#200](https://github.com/UNCW-CSC-450/450project-team-3/issues/200)
  - [#199](https://github.com/UNCW-CSC-450/450project-team-3/issues/199)
