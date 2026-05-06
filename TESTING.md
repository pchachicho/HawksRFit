# TESTING.md

## Team Member 1 - Landen Ramsey

### User Story Easy-to-use login and registration interface

**Issue #40** — *As a HawkFit user, I want the login and registration pages to be simple, clearly labeled, and easy to navigate so that I can quickly access or create an account without confusion or assistance.*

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
| **TC-03** *(Negative)* | Register with a valid `@uncw.edu` email but observe production email delivery behavior |
| Preconditions | Deployed API is reachable |
| Steps to reproduce / input | 1. `POST /api/auth/register`<br>2. Payload with valid `@uncw.edu` email and strong password |
| Expected result | Registration succeeds or returns a safe JSON error |
| Actual result | `500 Internal Server Error` with exposed SMTP/nodemailer stack trace |
| **Pass / Fail** | **Fail** — [Issue #200](https://github.com/UNCW-CSC-450/450project-team-3/issues/200) |

| Field | Details |
|---|---|
| **TC-04** *(Negative)* | Reset password with invalid token should not mis-validate password fields |
| Preconditions | Deployed API is reachable |
| Steps to reproduce / input | 1. `POST /api/auth/reset-password`<br>2. Payload includes `token`, `newPassword`, `confirmPassword` |
| Expected result | Token-related error (invalid/expired token) |
| Actual result | `400` with `{"error":"Password is required."}` despite password being provided |
| **Pass / Fail** | **Fail** — [Issue #199](https://github.com/UNCW-CSC-450/450project-team-3/issues/199) |

| Field | Details |
|---|---|
| **TC-05** *(Edge Case)* | Forgot password for unknown UNCW user returns generic success |
| Preconditions | Deployed API is reachable |
| Steps to reproduce / input | 1. `POST /api/auth/forgot-password`<br>2. Payload: `{"email":"nouser@uncw.edu"}` |
| Expected result | Generic success response to avoid user enumeration |
| Actual result | `200` with `{"success":true}` |
| **Pass / Fail** | **Pass** |

| Field | Details |
|---|---|
| **TC-06** *(Negative)* | Login with missing email/password should return validation error |
| Preconditions | Deployed API is reachable |
| Steps to reproduce / input | 1. `POST /api/auth/login`<br>2. Payload: `{"email":"","password":""}` |
| Expected result | Clear validation error for required fields |
| Actual result | `400` with `{"error":"UNCW email is required."}` |
| **Pass / Fail** | **Pass** |

---

## Team Member 2 - Template

### User Story Under Test

**Issue #<id>** — *<user story title>*

**Acceptance Criteria:**
- <criterion 1>
- <criterion 2>
- <criterion 3>

### Test Cases

| Field | Details |
|---|---|
| **TC-XX** | <test case name> |
| Preconditions | <what must be true first> |
| Steps to reproduce / input | 1. <step 1><br>2. <step 2><br>3. <step 3> |
| Expected result | <expected behavior> |
| Actual result | <actual behavior> |
| **Pass / Fail** | **Pass/Fail** |

---

## Team Member 3 - Template

### User Story Under Test

**Issue #<id>** — *<user story title>*

**Acceptance Criteria:**
- <criterion 1>
- <criterion 2>
- <criterion 3>

### Test Cases

| Field | Details |
|---|---|
| **TC-XX** | <test case name> |
| Preconditions | <what must be true first> |
| Steps to reproduce / input | 1. <step 1><br>2. <step 2><br>3. <step 3> |
| Expected result | <expected behavior> |
| Actual result | <actual behavior> |
| **Pass / Fail** | **Pass/Fail** |

---

## Team Member 4 - Template

### User Story Under Test

**Issue #<id>** — *<user story title>*

**Acceptance Criteria:**
- <criterion 1>
- <criterion 2>
- <criterion 3>

### Test Cases

| Field | Details |
|---|---|
| **TC-XX** | <test case name> |
| Preconditions | <what must be true first> |
| Steps to reproduce / input | 1. <step 1><br>2. <step 2><br>3. <step 3> |
| Expected result | <expected behavior> |
| Actual result | <actual behavior> |
| **Pass / Fail** | **Pass/Fail** |

---

## Team Member 5 - Template

### User Story Under Test

**Issue #<id>** — *<user story title>*

**Acceptance Criteria:**
- <criterion 1>
- <criterion 2>
- <criterion 3>

### Test Cases

| Field | Details |
|---|---|
| **TC-XX** | <test case name> |
| Preconditions | <what must be true first> |
| Steps to reproduce / input | 1. <step 1><br>2. <step 2><br>3. <step 3> |
| Expected result | <expected behavior> |
| Actual result | <actual behavior> |
| **Pass / Fail** | **Pass/Fail** |
