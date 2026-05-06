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

## Team Member 2 - James Bostick

### User Story Enter PR From Profile Page

**Issue #40** — *As a registered user, I want to enter my new PRs from the Profile Page.*

**Acceptance Criteria:**
- If the user is on the Profile page, they can enter a PR using a drop-down menu and an input menu then the system sends their PR to the database and displays it
- If the Enter PR screen fails to load, when the user clicks the PR button, then the system displays an error message and remains on the Profile page.

### Test Cases

| Field | Details |
|---|---|
| **TC-01** | Entering Negative number should return Invalid Number error |
| Preconditions | User is Signed In |
| Steps to reproduce / input | 1.`Select any category`<br>2.`Insert Negative number`<br>3.`Press Save PR Button` |
| Expected result | Error: Invalid Number |
| Actual result | `PR Successfully Saved` |
| **Pass / Fail** | **Fail** |

| Field | Details |
|---|---|
| **TC-02** | Entering Large Numbers Should Return Invalid Number error |
| Preconditions | User is Signed in |
| Steps to reproduce / input | 1. `Select PR Box`<br>2.`Insert large number suck as 10000`<br>3.`Press Save PR` |
| Expected result | Invalid Number Error |
| Actual result | `Saved PR` |
| **Pass / Fail** | **Fail** |

| Field | Details |
|---|---|
| **TC-03** | Insert New Squat PR |
| Preconditions | User Logged In |
| Steps to reproduce / input | 1. `Select Squat Category`<br>2. `Enter Number 215`<br>3. `Press Save PR button` |
| Expected result | System Saves PR |
| Actual result | `PR Saved Successfully` |
| **Pass / Fail** | **Pass** |

| Field | Details |
|---|---|
| **TC-04** | Insert New Deadlift PR |
| Preconditions | User Logged In |
| Steps to reproduce / input | 1. `Select Deadlift Category`<br>2. `Enter Number 300`<br>3. `Press Save PR button` |
| Expected result | System Saves PR |
| Actual result | `PR Saved Successfully` |
| **Pass / Fail** | **Pass** |

| Field | Details |
|---|---|
| **TC-05** | User Attempts To Use Special Character |
| Preconditions | User Logged In |
| Steps to reproduce / input | 1. `Select PR Box`<br>2. `Attempt to type any Special Character`|
| Expected result | No Character Typed |
| Actual result | No Character Typed |
| **Pass / Fail** | **Pass** |

| Field | Details |
|---|---|
| **TC-06** | User Attempts to Enter Empty PR |
| Preconditions | User Logged in |
| Steps to reproduce / input | 1. `Select Any Category`<br>2.`Press Save PR Button` |
| Expected result | Error Message Saying Please Enter A Valid Number |
| Actual result | `Error Message Saying Please Enter A Valid Number` |
| **Pass / Fail** | **Pass** |

---

## Team Member 3 - Bennett Marsee

### User Story Under Test

**Issue #23** — *User Story: Add a Friend by Entering User Information*

**Acceptance Criteria:**
- If the entered user information matches an existing user,
When the user clicks the Add button,
Then the system adds that user to the friends list and confirms success.
- If the entered user information does not match any existing user,
When the user clicks the Add button,
Then the system displays a message and does not add a friend.

### Test Cases

| Field | Details |
|---|---|
| **TC-01** | User enters another user's username to add them as a friend |
| Preconditions | User is logged in |
| Steps to reproduce / input | 1. `Select profile drop down menu`<br>2. `Enter friends username`<br>3. `Select Add Friend button` |
| Expected result | System adds friend to friends list |
| Actual result | `Friend added` |
| **Pass / Fail** | **Pass** |

| Field | Details |
|---|---|
| **TC-02** | User Attempts to remove friend |
| Preconditions | User Logged in |
| Steps to reproduce / input | 1. `Select profile drop down menu`<br>2.`Select Edit Profile`<br>3. `Select Add Friend button`<br>4.`Select remove friend` |
| Expected result | Friend is removed from friends list |
| Actual result | `Friend Removed` |
| **Pass / Fail** | **Pass** |

**Issue #7** — *User Story: View Live Rec Data on Home Page*

**Acceptance Criteria:**
- If the user loads the home page and the data source is available,
When the page finishes loading,
Then the system displays the updated data pulled from the external data source.
- If the external data source is unavailable or returns an error,
When the home page loads,
Then the system displays a placeholder message instead of the live data.

| Field | Details |
|---|---|
| **TC-03** | User selects the 'View More' button next to the Live Rec Data Preview |
| Preconditions | Database is running |
| Steps to reproduce / input | 1. `Select the Home button`<br>2.`Select the View More button` |
| Expected result | User is navigated to the Live Rec Data screen |
| Actual result | User is taken to the Live Rec Center Busyness screen |
| **Pass / Fail** | **Pass** |

**Issue #10** — *User Story: Navigate to Leaderboard Page*

**Acceptance Criteria:**
- If the user is on the home page,
When they click the Leaderboard button,
Then the system takes them to the Leaderboard page.
- If the Leaderboard page fails to load,
When the user clicks the Leaderboard button,
Then the system displays an error message and remains on the home page.

| Field | Details |
|---|---|
| **TC-04** | User selects the 'View More' button next to the Leaderboards |
| Preconditions | Database is running |
| Steps to reproduce / input | 1. `Select the Home button`<br>2.`Select the View More button` |
| Expected result | User is navigated to the Leaderboards screen |
| Actual result | User is taken to the Leaderboards screen |
| **Pass / Fail** | **Pass** |

**Issue #11** — *User Story: Navigate to Workout Creation Page*

**Acceptance Criteria:**
- If the user is on the home page,
When they click the Workout Creation button,
Then the system takes them to the Workout Creation page.
- If the Workout Creation page fails to load,
When the user clicks the Workout Creation button,
Then the system displays an error message and remains on the home page.

| Field | Details |
|---|---|
| **TC-05** | User selects the 'View More' button next to the Workout Split |
| Preconditions | Database is running |
| Steps to reproduce / input | 1. `Select the Home button`<br>2.`Select the View More button` |
| Expected result | User is navigated to the Workout Split screen |
| Actual result | User is taken to the Workout Split screen |
| **Pass / Fail** | **Pass** |

**Issue #206** — *User Story: Navigate to Rec Updates Page*

**Acceptance Criteria:**
- If the user is on the home page,
When they click the Live Rec Busyness button,
Then the system takes them to the Live Rec Busyness page.
- If the Live Rec Busyness page fails to load,
When the user clicks the Live Rec Busyness button,
Then the system displays an error message and remains on the home page.

| Field | Details |
|---|---|
| **TC-06** | User selects the 'View More' button next to the Rec Updates |
| Preconditions | Database is running |
| Steps to reproduce / input | 1. `Select the Home button`<br>2.`Select the View More button` |
| Expected result | User is navigated to the Updates & Notices screen |
| Actual result | User is taken to the Updates & Notices screen |
| **Pass / Fail** | **Pass** |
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
