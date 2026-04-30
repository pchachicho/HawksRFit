/**
 * Server (Backend API)
 * --------------------
 * Main Express server handling:
 * - PR (Personal Record) storage and retrieval
 * - Profile image upload and retrieval
 * - Machine reports (temporary in-memory storage)
 * - Leaderboards
 * - External facility data API
 *
 * Uses:
 * - Prisma for database access
 * - Multer for file uploads
 */

import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import cors from "cors";
import "dotenv/config";
import bcrypt from "bcrypt";
import multer from "multer";
import crypto from "crypto";
import multerS3 from "multer-s3";
import { S3Client } from "@aws-sdk/client-s3";
import { PrismaClient } from "@prisma/client";
import { sendPasswordResetEmail, sendVerificationEmail } from "./lib/email.js";

/**
 * Prisma client for database operations
 */
export const prisma = new PrismaClient();

/**
 * Initialize Express app
 */
const app = express();
const port = Number(process.env.PORT ?? 3000);

// `type` imports are erased at compile time and are only used for TypeScript checking.
type RequestWithFile = Request & {
  file?: Express.Multer.File;
};

/**
 * Middleware
 */
app.use(
  cors({
    origin: [
      "http://localhost:5173",
      "http://67.202.12.100:5173",
      "https://hawksrfit.tech",
      "https://www.hawksrfit.tech",
      "http://hawksrfit.tech",
      "http://www.hawksrfit.tech",
    ],
    credentials: true,
  }),
);
app.use(express.json());

const SALT_ROUNDS = 12;
const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const appBaseUrl = (
  process.env.APP_BASE_URL ?? "http://localhost:5173"
).replace(/\/$/, "");
const resendCooldownByEmail = new Map<string, number>();
const forgotPasswordCooldownByEmail = new Map<string, number>();

/**
 * Checks whether a password includes at least one special character.
 *
 * Parameters:
 * - value: string
 *   Password text to inspect
 *
 * Returns:
 * - boolean
 *   True when the password contains at least one special character
 *
 * Exceptions:
 * - None
 */
const hasSpecialCharacter = (value: string) =>
  /[!@#$%^&*(),.?":{}|<>]/.test(value);

/**
 * Validates password strength requirements for account creation.
 *
 * Parameters:
 * - password: string
 *   Raw password submitted by the user
 *
 * Returns:
 * - string
 *   Empty string when valid, otherwise a user-facing validation message
 *
 * Exceptions:
 * - None
 */
const validatePassword = (password: string) => {
  if (password.length < 12) {
    return "Password must be at least 12 characters long.";
  }
  if (!/\d/.test(password)) {
    return "Password must include at least one number.";
  }
  if (!hasSpecialCharacter(password)) {
    return "Password must include at least one special character.";
  }
  return "";
};

const normalizeUncwEmail = (value: string) => {
  const trimmed = value.toLowerCase().trim();
  if (!trimmed) return null;
  if (trimmed.includes("@")) {
    if (!trimmed.endsWith("@uncw.edu")) return null;
    const [localPart] = trimmed.split("@");
    return localPart ? trimmed : null;
  }
  return `${trimmed}@uncw.edu`;
};

const generateEmailVerificationToken = () =>
  crypto.randomBytes(32).toString("hex");

const hashVerificationToken = (token: string) =>
  crypto.createHash("sha256").update(token).digest("hex");

const createVerificationUrl = (token: string) =>
  `${appBaseUrl}/verify-email?token=${encodeURIComponent(token)}`;

const createPasswordResetUrl = (token: string) =>
  `${appBaseUrl}/reset-password?token=${encodeURIComponent(token)}`;

const issueEmailVerificationToken = async (userId: number) => {
  const token = generateEmailVerificationToken();
  const tokenHash = hashVerificationToken(token);
  const expiresAt = new Date(Date.now() + EMAIL_VERIFICATION_TTL_MS);

  await prisma.emailVerificationToken.deleteMany({
    where: {
      userId,
      consumedAt: null,
    },
  });

  await prisma.emailVerificationToken.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
    },
  });

  return token;
};

const issuePasswordResetToken = async (userId: number) => {
  const token = generateEmailVerificationToken();
  const tokenHash = hashVerificationToken(token);
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);

  await prisma.passwordResetToken.deleteMany({
    where: {
      userId,
      consumedAt: null,
    },
  });

  await prisma.passwordResetToken.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
    },
  });

  return token;
};

const toDateKey = (value: Date) => value.toISOString().slice(0, 10);

const previousDateKey = (dateKey: string) => {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return toDateKey(date);
};

const computeCurrentStreak = (workoutDates: Date[]) => {
  if (workoutDates.length === 0) return 0;

  const uniqueDays = Array.from(new Set(workoutDates.map(toDateKey))).sort();
  let streak = 1;
  let cursor = uniqueDays[uniqueDays.length - 1];

  while (uniqueDays.includes(previousDateKey(cursor))) {
    streak += 1;
    cursor = previousDateKey(cursor);
  }

  return streak;
};

const facilityFallbackData = [
  {
    FacilityId: 1,
    LocationId: 1,
    LocationName: "UNCW Student Recreation Center",
    LastCount: 0,
    TotalCapacity: 400,
    IsClosed: false,
    LastUpdated: new Date().toISOString(),
  },
  {
    FacilityId: 2,
    LocationId: 2,
    LocationName: "Natatorium",
    LastCount: 0,
    TotalCapacity: 150,
    IsClosed: false,
    LastUpdated: new Date().toISOString(),
  },
  {
    FacilityId: 3,
    LocationId: 3,
    LocationName: "Functional Training Area",
    LastCount: 0,
    TotalCapacity: 120,
    IsClosed: false,
    LastUpdated: new Date().toISOString(),
  },
];

type RecCenterEvent = {
  id: string;
  title: string;
  description: string;
  start: string;
  end: string | null;
  location: string | null;
  sourceUrl: string;
};

const REC_EVENTS_PAGE_URL =
  "https://events.uncw.edu/EmsWebApp/CustomBrowseEvents.aspx?data=k1cH%2b4E%2fwKe2eEpmHQVtA0HlktC8tOKYrsOPJZ5%2b%2fndOD7CQpQrTpBpWWtCigcPgqSPfNKU44idGSHnl9riGXpkpWF1lAgxvudITynNnAVNADP6JX9XxSUXhBKB14icCv%2fcVegJCRVqlo7xl1VUXKYPH%2b2A%2f3ZTrAoNvZeOb1aQpp4OUvpGdTw%3d%3d";
const REC_EVENTS_SOURCE_URL = REC_EVENTS_PAGE_URL;
const REC_EVENTS_PAGE_REFERER = "https://uncw.edu/campusrec/";
const REC_EVENTS_API_URL =
  "https://events.uncw.edu/EmsWebApp/AnonymousServersApi.aspx/CustomBrowseEvents";
const REC_EVENTS_TTL_MS = 6 * 60 * 60 * 1000;
const REC_EVENTS_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml",
  "Accept-Language": "en-US,en;q=0.9",
  Referer: REC_EVENTS_PAGE_REFERER,
  "Sec-Fetch-Dest": "document",
  "Sec-Fetch-Mode": "navigate",
  "Sec-Fetch-Site": "cross-site",
};

const recEventsCache = new Map<
  number,
  {
    fetchedAtMs: number;
    events: RecCenterEvent[];
  }
>();

let recEventsSourceConfigCache: {
  fetchedAtMs: number;
  customBrowseData: Record<string, unknown>;
  refererUrl: string;
} | null = null;

const getWeekBounds = (weekOffset: number) => {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - start.getDay() + weekOffset * 7);

  const end = new Date(start);
  end.setDate(end.getDate() + 7);

  return { start, end };
};

const toEmsDateString = (value: Date) =>
  `${value.getFullYear()}-${value.getMonth() + 1}-${value.getDate()} ${value
    .getHours()
    .toString()
    .padStart(2, "0")}:${value.getMinutes().toString().padStart(2, "0")}:${value
    .getSeconds()
    .toString()
    .padStart(2, "0")}`;

const parseEmsDate = (value: unknown) => {
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
};

const extractRecEventsSourceConfig = (
  html: string,
): {
  customBrowseData: Record<string, unknown>;
  refererUrl: string;
} => {
  const match = html.match(
    /vems\.browse\.CustomBrowseData\s*=\s*(\{[\s\S]*?\});/,
  );
  if (!match) {
    throw new Error("Unable to locate CustomBrowseData in events page source.");
  }

  const customBrowseData = JSON.parse(match[1]) as Record<string, unknown>;
  const refererUrl =
    typeof customBrowseData.EncryptD === "string" &&
    customBrowseData.EncryptD.length > 0
      ? customBrowseData.EncryptD
      : REC_EVENTS_PAGE_URL;

  return { customBrowseData, refererUrl };
};

const getRecEventsSourceConfig = async () => {
  const isCacheFresh =
    recEventsSourceConfigCache &&
    Date.now() - recEventsSourceConfigCache.fetchedAtMs <= REC_EVENTS_TTL_MS;

  if (isCacheFresh && recEventsSourceConfigCache) {
    return recEventsSourceConfigCache;
  }

  const response = await fetch(REC_EVENTS_PAGE_URL, {
    headers: REC_EVENTS_HEADERS,
  });

  if (!response.ok) {
    throw new Error(`Events page request failed with ${response.status}.`);
  }

  const html = await response.text();
  const parsed = extractRecEventsSourceConfig(html);
  recEventsSourceConfigCache = {
    fetchedAtMs: Date.now(),
    ...parsed,
  };

  return recEventsSourceConfigCache;
};

const fetchRecEventsFromSource = async (weekOffset: number) => {
  const { start, end } = getWeekBounds(weekOffset);
  const sourceConfig = await getRecEventsSourceConfig();
  const payload = JSON.stringify({
    date: toEmsDateString(start),
    data: {
      ...sourceConfig.customBrowseData,
      Format: 1,
    },
  });

  const response = await fetch(REC_EVENTS_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json; charset=UTF-8",
      Referer: sourceConfig.refererUrl,
      "User-Agent": REC_EVENTS_HEADERS["User-Agent"],
      Accept: "application/json, text/javascript, */*; q=0.01",
    },
    body: payload,
  });

  if (!response.ok) {
    throw new Error(`Events API request failed with ${response.status}.`);
  }

  const outer = (await response.json()) as { d?: string };
  if (!outer.d) {
    throw new Error(
      "Events API response did not include expected data payload.",
    );
  }

  const inner = JSON.parse(outer.d) as {
    MonthlyBookingResults?: Array<Record<string, unknown>>;
  };

  const events = (inner.MonthlyBookingResults ?? [])
    .map((booking) => {
      const startDate =
        parseEmsDate(booking.EventStart) ?? parseEmsDate(booking.GmtStart);
      if (!startDate) return null;
      const endDate =
        parseEmsDate(booking.EventEnd) ?? parseEmsDate(booking.GmtEnd);

      return {
        id: `${String(booking.Id ?? booking.InternalId ?? booking.EventName ?? "event")}-${startDate.toISOString()}`,
        title: String(booking.EventName ?? "Campus Recreation Event").trim(),
        description: String(
          booking.GroupName ?? booking.Location ?? "Campus Recreation event",
        ).trim(),
        start: startDate.toISOString(),
        end: endDate ? endDate.toISOString() : null,
        location:
          typeof booking.Location === "string" && booking.Location.trim()
            ? booking.Location
            : "UNCW Campus Recreation",
        sourceUrl: sourceConfig.refererUrl,
      } as RecCenterEvent;
    })
    .filter((event): event is RecCenterEvent => Boolean(event))
    .filter((event) => {
      const startMs = new Date(event.start).getTime();
      return startMs >= start.getTime() && startMs < end.getTime();
    })
    .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());

  return events;
};

const themeModeValues = new Set(["DARK", "LIGHT", "SYSTEM"]);
const unitValues = new Set(["IMPERIAL", "METRIC"]);
const visibilityValues = new Set(["PUBLIC", "FRIENDS", "PRIVATE"]);
const prismaWithSettings = prisma as PrismaClient & {
  userSettings: {
    upsert: (args: unknown) => Promise<unknown>;
  };
};

const userPublicSelect = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  emailVerifiedAt: true,
  role: true,
  profileImage: true,
  displayName: true,
  bio: true,
} as const;

/**
 * POST /api/auth/register
 * -----------------------
 * Creates a new user account after validating required fields
 * and password rules, then stores a hashed password.
 *
 * Parameters:
 * - req.body.firstName?: string
 *   User's first name
 * - req.body.lastName?: string
 *   User's last name
 * - req.body.email?: string
 *   UNCW email address used for login
 * - req.body.password?: string
 *   Raw password to validate and hash
 * - req.body.confirmPassword?: string
 *   Password confirmation that must match password
 *
 * Returns:
 * - 201 with a sanitized user payload when registration succeeds
 * - 400/409 with an error message when validation fails
 *
 * Exceptions:
 * - May propagate database or hashing failures to Express if an unexpected error occurs
 */
app.post("/api/auth/register", async (req, res) => {
  const {
    firstName,
    lastName,
    email,
    password,
    confirmPassword,
  }: {
    firstName?: string;
    lastName?: string;
    email?: string;
    password?: string;
    confirmPassword?: string;
  } = req.body;

  if (!firstName?.trim()) {
    res.status(400).json({ error: "First name is required." });
    return;
  }
  if (!lastName?.trim()) {
    res.status(400).json({ error: "Last name is required." });
    return;
  }
  if (!email?.trim()) {
    res.status(400).json({ error: "UNCW email is required." });
    return;
  }

  const normalizedEmail = normalizeUncwEmail(email);
  if (!normalizedEmail) {
    res.status(400).json({ error: "Email must end in @uncw.edu." });
    return;
  }

  if (!password) {
    res.status(400).json({ error: "Password is required." });
    return;
  }

  const passwordError = validatePassword(password);
  if (passwordError) {
    res.status(400).json({ error: passwordError });
    return;
  }

  if (password !== confirmPassword) {
    res.status(400).json({ error: "Passwords do not match." });
    return;
  }

  const existingUser = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });
  if (existingUser) {
    res
      .status(409)
      .json({ error: "An account with this email already exists." });
    return;
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  const user = await prisma.user.create({
    data: {
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: normalizedEmail,
      passwordHash,
    },
    select: userPublicSelect,
  });

  const verificationToken = await issueEmailVerificationToken(user.id);
  const verificationUrl = createVerificationUrl(verificationToken);
  await sendVerificationEmail({
    to: user.email,
    verificationUrl,
  });

  res.status(201).json({
    user,
    verificationRequired: true,
    message: "Account created. Check your email to verify your account.",
  });
});

app.get("/api/auth/verify-email", async (req, res) => {
  const rawToken = req.query.token;
  if (typeof rawToken !== "string" || !rawToken.trim()) {
    res.status(400).json({ error: "Verification token is required." });
    return;
  }

  const tokenHash = hashVerificationToken(rawToken);
  const verificationRecord = await prisma.emailVerificationToken.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: userPublicSelect,
      },
    },
  });

  if (!verificationRecord) {
    res.status(400).json({ error: "Verification token is invalid." });
    return;
  }

  if (verificationRecord.consumedAt) {
    res.status(400).json({ error: "Verification token was already used." });
    return;
  }

  if (verificationRecord.expiresAt.getTime() < Date.now()) {
    res.status(400).json({ error: "Verification token has expired." });
    return;
  }

  await prisma.$transaction([
    prisma.user.update({
      where: { id: verificationRecord.userId },
      data: { emailVerifiedAt: new Date() },
    }),
    prisma.emailVerificationToken.update({
      where: { id: verificationRecord.id },
      data: { consumedAt: new Date() },
    }),
  ]);

  res.json({ success: true, user: verificationRecord.user });
});

app.post("/api/auth/resend-verification", async (req, res) => {
  const { email }: { email?: string } = req.body;
  if (!email?.trim()) {
    res.status(400).json({ error: "UNCW email is required." });
    return;
  }

  const normalizedEmail = normalizeUncwEmail(email);
  if (!normalizedEmail) {
    res.status(400).json({ error: "Email must end in @uncw.edu." });
    return;
  }

  const lastSentAt = resendCooldownByEmail.get(normalizedEmail) ?? 0;
  if (Date.now() - lastSentAt < RESEND_COOLDOWN_MS) {
    res.status(429).json({
      error:
        "Please wait a moment before requesting another verification email.",
    });
    return;
  }

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: {
      id: true,
      email: true,
      emailVerifiedAt: true,
    },
  });

  if (!user) {
    res.json({ success: true });
    return;
  }

  if (user.emailVerifiedAt) {
    res.status(400).json({ error: "This account is already verified." });
    return;
  }

  const verificationToken = await issueEmailVerificationToken(user.id);
  const verificationUrl = createVerificationUrl(verificationToken);
  await sendVerificationEmail({
    to: user.email,
    verificationUrl,
  });
  resendCooldownByEmail.set(normalizedEmail, Date.now());

  res.json({ success: true });
});

app.post("/api/auth/forgot-password", async (req, res) => {
  const { email }: { email?: string } = req.body;
  if (!email?.trim()) {
    res.status(400).json({ error: "UNCW email is required." });
    return;
  }

  const normalizedEmail = normalizeUncwEmail(email);
  if (!normalizedEmail) {
    res.status(400).json({ error: "Email must end in @uncw.edu." });
    return;
  }

  const lastSentAt = forgotPasswordCooldownByEmail.get(normalizedEmail) ?? 0;
  if (Date.now() - lastSentAt < RESEND_COOLDOWN_MS) {
    res.status(429).json({
      error: "Please wait a moment before requesting another reset email.",
    });
    return;
  }

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: {
      id: true,
      email: true,
    },
  });

  if (user) {
    const resetToken = await issuePasswordResetToken(user.id);
    const resetUrl = createPasswordResetUrl(resetToken);
    await sendPasswordResetEmail({
      to: user.email,
      resetUrl,
    });
  }
  forgotPasswordCooldownByEmail.set(normalizedEmail, Date.now());

  // Return success even if the account doesn't exist to avoid account enumeration.
  res.json({ success: true });
});

app.post("/api/auth/reset-password", async (req, res) => {
  const {
    token,
    password,
    confirmPassword,
  }: {
    token?: string;
    password?: string;
    confirmPassword?: string;
  } = req.body;

  if (!token?.trim()) {
    res.status(400).json({ error: "Reset token is required." });
    return;
  }
  if (!password) {
    res.status(400).json({ error: "Password is required." });
    return;
  }
  if (password !== confirmPassword) {
    res.status(400).json({ error: "Passwords do not match." });
    return;
  }

  const passwordError = validatePassword(password);
  if (passwordError) {
    res.status(400).json({ error: passwordError });
    return;
  }

  const tokenHash = hashVerificationToken(token);
  const resetRecord = await prisma.passwordResetToken.findUnique({
    where: { tokenHash },
  });

  if (!resetRecord) {
    res.status(400).json({ error: "Reset token is invalid." });
    return;
  }
  if (resetRecord.consumedAt) {
    res.status(400).json({ error: "Reset token was already used." });
    return;
  }
  if (resetRecord.expiresAt.getTime() < Date.now()) {
    res.status(400).json({ error: "Reset token has expired." });
    return;
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  await prisma.$transaction([
    prisma.user.update({
      where: { id: resetRecord.userId },
      data: { passwordHash },
    }),
    prisma.passwordResetToken.update({
      where: { id: resetRecord.id },
      data: { consumedAt: new Date() },
    }),
    prisma.passwordResetToken.deleteMany({
      where: {
        userId: resetRecord.userId,
        id: { not: resetRecord.id },
      },
    }),
  ]);

  res.json({ success: true });
});

/**
 * POST /api/auth/login
 * --------------------
 * Authenticates an existing user with email and password.
 *
 * Parameters:
 * - req.body.email?: string
 *   UNCW email address for the account
 * - req.body.password?: string
 *   Raw password to compare against the stored hash
 *
 * Returns:
 * - 200 with a sanitized user payload when authentication succeeds
 * - 400/401 with an error message when credentials are missing or invalid
 *
 * Exceptions:
 * - May propagate database or hashing failures to Express if an unexpected error occurs
 */
app.post("/api/auth/login", async (req, res) => {
  const { email, password }: { email?: string; password?: string } = req.body;

  if (!email?.trim()) {
    res.status(400).json({ error: "UNCW email is required." });
    return;
  }
  if (!password) {
    res.status(400).json({ error: "Password is required." });
    return;
  }

  const normalizedEmail = normalizeUncwEmail(email);
  if (!normalizedEmail) {
    res.status(400).json({ error: "Email must end in @uncw.edu." });
    return;
  }
  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });

  if (!user) {
    res.status(401).json({ error: "Invalid email or password." });
    return;
  }

  const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
  if (!isPasswordValid) {
    res.status(401).json({ error: "Invalid email or password." });
    return;
  }

  // TODO: Re-enable once AWS SES is out of sandbox mode
  // if (!user.emailVerifiedAt) {
  //   res.status(403).json({
  //     error:
  //       "Please verify your email before logging in. Request a new verification email if needed.",
  //     requiresEmailVerification: true,
  //   });
  //   return;
  // }

  res.json({
    user: {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      role: user.role,
    },
  });
});
/**
 * S3 client for profile image uploads
 * - Region and bucket configured via environment variables
 */
const s3 = new S3Client({ region: process.env.AWS_REGION ?? "us-east-1" });

/**
 * Multer storage configuration using S3
 * - Uploads files directly to S3 bucket
 * - Stores under profile-images/ prefix with timestamp to avoid conflicts
 * - Content type detected automatically
 */
const upload = multer({
  storage: multerS3({
    s3,
    bucket: process.env.S3_BUCKET ?? "hawksrfit-uploads",
    contentType: multerS3.AUTO_CONTENT_TYPE,
    key: (
      _req: Express.Request,
      file: Express.Multer.File,
      cb: (error: Error | null, key: string) => void,
    ) => {
      const uniqueName = `${Date.now()}-${file.originalname.replace(/\s+/g, "-")}`;
      cb(null, `profile-images/${uniqueName}`);
    },
  }),
});

/**
 * Request logger (for debugging)
 */
app.use((req: Request, _res: Response, next: NextFunction) => {
  console.log(`Request: ${req.method} ${req.url}`);
  next();
});

/**
 * Root route (health check)
 */
app.get("/", (_req, res) => {
  res.send("Server is running!");
});

app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    version: process.env.VITE_APP_VERSION ?? "dev",
    uptime: Math.floor(process.uptime()),
  });
});

/**
 * GET /api/pr
 * -----------
 * Fetch PRs for a user
 * - If userId is provided → filter by user
 * - Otherwise → return all PRs
 */
app.get("/api/pr", async (req, res) => {
  const userId = Number(req.query.userId);

  try {
    const prs = await prisma.pR.findMany({
      where: Number.isNaN(userId) ? {} : { userId },
      orderBy: { id: "desc" },
    });

    res.json(prs);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Database error" });
  }
});

/**
 * POST /api/pr
 * ------------
 * Save a new PR
 */
app.post("/api/pr", async (req, res) => {
  const { exercise, value, userId } = req.body;

  try {
    const pr = await prisma.pR.create({
      data: {
        exercise,
        value: Number(value),
        userId: Number(userId) || 1, // fallback if missing
      },
    });

    res.json(pr);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Database error" });
  }
});

/**
 * POST /api/users/:id/profile-image
 * ---------------------------------
 * Uploads a profile image for a user
 */
app.post(
  "/api/users/:id/profile-image",
  upload.single("profileImage"),
  async (req: Request, res: Response) => {
    const userId = Number(req.params.id);
    const requestWithFile = req as RequestWithFile;

    if (!requestWithFile.file) {
      return res.status(400).json({ error: "No file uploaded" });
    }

    try {
      // S3 returns the full URL in file.location (multer-s3 extends the file object)
      const imagePath = (
        requestWithFile.file as Express.Multer.File & { location: string }
      ).location;

      const updatedUser = await prisma.user.update({
        where: { id: userId },
        data: { profileImage: imagePath },
        select: userPublicSelect,
      });

      res.json(updatedUser);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Failed to upload profile image" });
    }
  },
);

/**
 * GET /api/users/:id/profile-image
 * --------------------------------
 * Retrieves the profile image path for a user
 */
app.get("/api/users/:id/profile-image", async (req, res) => {
  const userId = Number(req.params.id);

  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { profileImage: true },
    });

    res.json({ profileImage: user?.profileImage ?? null });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch profile image" });
  }
});

/**
 * GET /api/users/:id/profile
 * --------------------------
 * Retrieves editable profile fields for a user.
 */
app.get("/api/users/:id/profile", async (req, res) => {
  const userId = Number(req.params.id);
  if (!Number.isFinite(userId)) {
    res.status(400).json({ error: "Valid user id is required." });
    return;
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: userPublicSelect,
    });
    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    res.json({ user });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Unable to load profile." });
  }
});

/**
 * GET /api/users/:id/settings
 * ---------------------------
 * Returns persisted user settings, creating defaults on first access.
 */
app.get("/api/users/:id/settings", async (req, res) => {
  const userId = Number(req.params.id);
  if (!Number.isFinite(userId)) {
    res.status(400).json({ error: "Valid user id is required." });
    return;
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });
    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    const settings = await prismaWithSettings.userSettings.upsert({
      where: { userId },
      update: {},
      create: { userId },
    });

    res.json(settings);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Unable to load user settings." });
  }
});

/**
 * PATCH /api/users/:id/settings
 * -----------------------------
 * Updates persisted user settings with validation.
 */
app.patch("/api/users/:id/settings", async (req, res) => {
  const userId = Number(req.params.id);
  if (!Number.isFinite(userId)) {
    res.status(400).json({ error: "Valid user id is required." });
    return;
  }

  const {
    themeMode,
    notificationsEmail,
    notificationsInApp,
    quietHoursEnabled,
    units,
    defaultWorkoutSplit,
    profileVisibility,
    allowFriendRequests,
    showEmailOnLeaderboard,
  }: {
    themeMode?: string;
    notificationsEmail?: boolean;
    notificationsInApp?: boolean;
    quietHoursEnabled?: boolean;
    units?: string;
    defaultWorkoutSplit?: string;
    profileVisibility?: string;
    allowFriendRequests?: boolean;
    showEmailOnLeaderboard?: boolean;
  } = req.body;

  const updateData: {
    themeMode?: "DARK" | "LIGHT" | "SYSTEM";
    notificationsEmail?: boolean;
    notificationsInApp?: boolean;
    quietHoursEnabled?: boolean;
    units?: "IMPERIAL" | "METRIC";
    defaultWorkoutSplit?: string;
    profileVisibility?: "PUBLIC" | "FRIENDS" | "PRIVATE";
    allowFriendRequests?: boolean;
    showEmailOnLeaderboard?: boolean;
  } = {};

  if (themeMode !== undefined) {
    const normalizedThemeMode = themeMode.toUpperCase() as
      | "DARK"
      | "LIGHT"
      | "SYSTEM";
    if (!themeModeValues.has(normalizedThemeMode)) {
      res
        .status(400)
        .json({ error: "themeMode must be one of LIGHT, DARK, or SYSTEM." });
      return;
    }
    updateData.themeMode = normalizedThemeMode;
  }
  if (notificationsEmail !== undefined) {
    if (typeof notificationsEmail !== "boolean") {
      res.status(400).json({ error: "notificationsEmail must be boolean." });
      return;
    }
    updateData.notificationsEmail = notificationsEmail;
  }
  if (notificationsInApp !== undefined) {
    if (typeof notificationsInApp !== "boolean") {
      res.status(400).json({ error: "notificationsInApp must be boolean." });
      return;
    }
    updateData.notificationsInApp = notificationsInApp;
  }
  if (quietHoursEnabled !== undefined) {
    if (typeof quietHoursEnabled !== "boolean") {
      res.status(400).json({ error: "quietHoursEnabled must be boolean." });
      return;
    }
    updateData.quietHoursEnabled = quietHoursEnabled;
  }
  if (units !== undefined) {
    const normalizedUnits = units.toUpperCase() as "IMPERIAL" | "METRIC";
    if (!unitValues.has(normalizedUnits)) {
      res.status(400).json({ error: "units must be IMPERIAL or METRIC." });
      return;
    }
    updateData.units = normalizedUnits;
  }
  if (defaultWorkoutSplit !== undefined) {
    if (!defaultWorkoutSplit.trim()) {
      res.status(400).json({ error: "defaultWorkoutSplit cannot be empty." });
      return;
    }
    updateData.defaultWorkoutSplit = defaultWorkoutSplit.trim();
  }
  if (profileVisibility !== undefined) {
    const normalizedVisibility = profileVisibility.toUpperCase() as
      | "PUBLIC"
      | "FRIENDS"
      | "PRIVATE";
    if (!visibilityValues.has(normalizedVisibility)) {
      res.status(400).json({
        error: "profileVisibility must be PUBLIC, FRIENDS, or PRIVATE.",
      });
      return;
    }
    updateData.profileVisibility = normalizedVisibility;
  }
  if (allowFriendRequests !== undefined) {
    if (typeof allowFriendRequests !== "boolean") {
      res.status(400).json({ error: "allowFriendRequests must be boolean." });
      return;
    }
    updateData.allowFriendRequests = allowFriendRequests;
  }
  if (showEmailOnLeaderboard !== undefined) {
    if (typeof showEmailOnLeaderboard !== "boolean") {
      res
        .status(400)
        .json({ error: "showEmailOnLeaderboard must be boolean." });
      return;
    }
    updateData.showEmailOnLeaderboard = showEmailOnLeaderboard;
  }

  if (Object.keys(updateData).length === 0) {
    res.status(400).json({ error: "No valid settings fields were provided." });
    return;
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });
    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    const settings = await prismaWithSettings.userSettings.upsert({
      where: { userId },
      update: updateData,
      create: { userId, ...updateData },
    });

    res.json(settings);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Unable to update settings." });
  }
});

/**
 * PATCH /api/users/:id/profile
 * ----------------------------
 * Updates editable profile fields.
 */
app.patch("/api/users/:id/profile", async (req, res) => {
  const userId = Number(req.params.id);
  if (!Number.isFinite(userId)) {
    res.status(400).json({ error: "Valid user id is required." });
    return;
  }

  const {
    firstName,
    lastName,
    displayName,
    bio,
    email,
  }: {
    firstName?: string;
    lastName?: string;
    displayName?: string;
    bio?: string;
    email?: string;
  } = req.body;

  const updateData: {
    firstName?: string;
    lastName?: string;
    displayName?: string | null;
    bio?: string | null;
    email?: string;
  } = {};

  if (firstName !== undefined) {
    if (!firstName.trim()) {
      res.status(400).json({ error: "First name cannot be empty." });
      return;
    }
    updateData.firstName = firstName.trim();
  }

  if (lastName !== undefined) {
    if (!lastName.trim()) {
      res.status(400).json({ error: "Last name cannot be empty." });
      return;
    }
    updateData.lastName = lastName.trim();
  }

  if (displayName !== undefined) {
    updateData.displayName = displayName.trim() || null;
  }

  if (bio !== undefined) {
    updateData.bio = bio.trim() || null;
  }

  if (email !== undefined) {
    const normalizedEmail = normalizeUncwEmail(email);
    if (!normalizedEmail) {
      res.status(400).json({ error: "Email must end in @uncw.edu." });
      return;
    }
    updateData.email = normalizedEmail;
  }

  if (Object.keys(updateData).length === 0) {
    res.status(400).json({ error: "No valid profile fields were provided." });
    return;
  }

  try {
    if (updateData.email) {
      const existingEmail = await prisma.user.findUnique({
        where: { email: updateData.email },
        select: { id: true },
      });
      if (existingEmail && existingEmail.id !== userId) {
        res.status(409).json({ error: "That email is already in use." });
        return;
      }
    }

    const user = await prisma.user.update({
      where: { id: userId },
      data: updateData,
      select: userPublicSelect,
    });
    res.json({ user });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Unable to update profile." });
  }
});

/**
 * POST /api/users/:id/change-password
 * -----------------------------------
 * Changes user password after verifying current password and policy requirements.
 */
app.post("/api/users/:id/change-password", async (req, res) => {
  const userId = Number(req.params.id);
  if (!Number.isFinite(userId)) {
    res.status(400).json({ error: "Valid user id is required." });
    return;
  }

  const {
    currentPassword,
    newPassword,
    confirmPassword,
  }: {
    currentPassword?: string;
    newPassword?: string;
    confirmPassword?: string;
  } = req.body;

  if (!currentPassword || !newPassword || !confirmPassword) {
    res.status(400).json({
      error: "currentPassword, newPassword, and confirmPassword are required.",
    });
    return;
  }

  if (newPassword !== confirmPassword) {
    res
      .status(400)
      .json({ error: "New password and confirmation must match." });
    return;
  }

  const passwordError = validatePassword(newPassword);
  if (passwordError) {
    res.status(400).json({ error: passwordError });
    return;
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, passwordHash: true },
    });
    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    const isCurrentPasswordValid = await bcrypt.compare(
      currentPassword,
      user.passwordHash,
    );
    if (!isCurrentPasswordValid) {
      res.status(401).json({ error: "Current password is incorrect." });
      return;
    }

    const newPasswordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash: newPasswordHash },
    });

    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Unable to change password." });
  }
});

/**
 * POST /api/friends
 * -----------------
 * Adds a friendship link using a UNCW username prefix or email.
 */
app.post("/api/friends", async (req, res) => {
  const { userId, friendUsername, friendEmail } = req.body as {
    userId?: number;
    friendUsername?: string;
    friendEmail?: string;
  };

  const currentUserId = Number(userId);
  if (!Number.isFinite(currentUserId)) {
    res.status(400).json({ error: "Valid userId is required." });
    return;
  }

  const friendInput = friendUsername ?? friendEmail ?? "";
  const normalizedFriendEmail = normalizeUncwEmail(friendInput);
  if (!normalizedFriendEmail) {
    res
      .status(400)
      .json({ error: "Friend must be a valid UNCW username/email." });
    return;
  }

  try {
    const currentUser = await prisma.user.findUnique({
      where: { id: currentUserId },
      select: { id: true, email: true },
    });
    if (!currentUser) {
      res.status(404).json({ error: "Current user not found." });
      return;
    }

    const friend = await prisma.user.findUnique({
      where: { email: normalizedFriendEmail },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        profileImage: true,
      },
    });
    if (!friend) {
      res.status(404).json({ error: "No user found for that UNCW username." });
      return;
    }

    if (friend.id === currentUser.id) {
      res.status(400).json({ error: "You cannot add yourself as a friend." });
      return;
    }

    const [leftId, rightId] =
      currentUser.id < friend.id
        ? [currentUser.id, friend.id]
        : [friend.id, currentUser.id];

    const friendship = await prisma.friendship.upsert({
      where: {
        userId_friendId: {
          userId: leftId,
          friendId: rightId,
        },
      },
      update: {},
      create: {
        userId: leftId,
        friendId: rightId,
      },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            profileImage: true,
          },
        },
        friend: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            profileImage: true,
          },
        },
      },
    });

    res.status(201).json({
      friendship,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Unable to add friend." });
  }
});

/**
 * GET /api/friends
 * ----------------
 * Lists friend users for a given user.
 */
app.get("/api/friends", async (req, res) => {
  const userId = Number(req.query.userId);
  if (!Number.isFinite(userId)) {
    res
      .status(400)
      .json({ error: "Valid userId query parameter is required." });
    return;
  }

  try {
    const friendships = await prisma.friendship.findMany({
      where: {
        OR: [{ userId }, { friendId: userId }],
      },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            profileImage: true,
          },
        },
        friend: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            profileImage: true,
          },
        },
      },
    });

    const friends = friendships.map((link) =>
      link.userId === userId ? link.friend : link.user,
    );

    res.json(friends);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Unable to load friends." });
  }
});

/**
 * DELETE /api/friends/:friendId
 * -----------------------------
 * Removes a friendship link for the current user.
 */
app.delete("/api/friends/:friendId", async (req, res) => {
  const userId = Number(req.query.userId);
  const friendId = Number(req.params.friendId);

  if (!Number.isFinite(userId) || !Number.isFinite(friendId)) {
    res.status(400).json({ error: "Valid userId and friendId are required." });
    return;
  }

  if (userId === friendId) {
    res.status(400).json({ error: "Cannot remove yourself from friends." });
    return;
  }

  const [leftId, rightId] =
    userId < friendId ? [userId, friendId] : [friendId, userId];

  try {
    const result = await prisma.friendship.deleteMany({
      where: {
        userId: leftId,
        friendId: rightId,
      },
    });

    if (result.count === 0) {
      res.status(404).json({ error: "Friendship not found." });
      return;
    }

    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Unable to remove friend." });
  }
});

/**
 * GET /api/leaderboards
 * ---------------------
 * Generates a leaderboard by consecutive-day workout streaks
 * among the logged-in user and their friends.
 */
app.get("/api/leaderboards", async (req, res) => {
  const userId = Number(req.query.userId);

  const category =
    typeof req.query.category === "string" && req.query.category !== "undefined"
      ? req.query.category
      : "streak";

  if (!Number.isFinite(userId)) {
    res
      .status(400)
      .json({ error: "Valid userId query parameter is required." });
    return;
  }

  const allowedCategories = [
    "benchPress",
    "squat",
    "deadlift",
    "overheadPress",
    "streak",
    "totalWorkouts",
  ];

  if (!allowedCategories.includes(category)) {
    res.status(400).json({ error: "Invalid leaderboard category." });
    return;
  }

  const exerciseMap: Record<string, string> = {
    benchPress: "Bench Press",
    squat: "Squat",
    deadlift: "Deadlift",
    overheadPress: "Overhead Press",
  };

  try {
    const friendships = await prisma.friendship.findMany({
      where: {
        OR: [{ userId }, { friendId: userId }],
      },
      select: {
        userId: true,
        friendId: true,
      },
    });

    const participantIds = new Set<number>([userId]);

    friendships.forEach((friendship) => {
      participantIds.add(
        friendship.userId === userId ? friendship.friendId : friendship.userId,
      );
    });

    const ids = Array.from(participantIds);

    const users = await prisma.user.findMany({
      where: {
        id: { in: ids },
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        displayName: true,
        email: true,
      },
    });

    let workouts: { userId: number; performedAt: Date }[] = [];

    try {
      workouts = await prisma.workout.findMany({
        where: {
          userId: { in: ids },
        },
        select: {
          userId: true,
          performedAt: true,
        },
        orderBy: {
          performedAt: "desc",
        },
      });
    } catch {
      const fallbackWorkouts = await prisma.workout.findMany({
        where: {
          userId: { in: ids },
        },
        select: {
          userId: true,
          createdAt: true,
        },
        orderBy: {
          createdAt: "desc",
        },
      });

      workouts = fallbackWorkouts.map((workout) => ({
        userId: workout.userId,
        performedAt: workout.createdAt,
      }));
    }

    const prs = await prisma.pR.findMany({
      where: {
        userId: { in: ids },
      },
      select: {
        userId: true,
        exercise: true,
        value: true,
      },
    });

    const workoutsByUser = new Map<number, Date[]>();

    for (const workout of workouts) {
      const dates = workoutsByUser.get(workout.userId) ?? [];
      dates.push(workout.performedAt);
      workoutsByUser.set(workout.userId, dates);
    }

    const leaderboard = users
      .map((user) => {
        const dates = workoutsByUser.get(user.id) ?? [];
        const streak = computeCurrentStreak(dates);
        const totalWorkouts = dates.length;

        let score = 0;

        if (category === "streak") {
          score = streak;
        } else if (category === "totalWorkouts") {
          score = totalWorkouts;
        } else {
          const exerciseName = exerciseMap[category];

          const bestPR = prs
            .filter(
              (pr) => pr.userId === user.id && pr.exercise === exerciseName,
            )
            .sort((a, b) => b.value - a.value)[0];

          score = bestPR?.value ?? 0;
        }

        return {
          userId: user.id,
          name:
            user.displayName ||
            `${user.firstName} ${user.lastName}`.trim() ||
            "Unknown User",
          email: user.email,
          streak,
          totalWorkouts,
          score,
        };
      })
      .sort(
        (a, b) =>
          b.score - a.score ||
          b.streak - a.streak ||
          b.totalWorkouts - a.totalWorkouts ||
          a.name.localeCompare(b.name),
      )
      .map((entry, index) => ({
        ...entry,
        position: index + 1,
      }));

    res.json(leaderboard);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Database error" });
  }
});

/**
 * Machine reports (temporary in-memory storage)
 */
const machineReports: {
  id: number;
  machineName: string;
  location: string;
  issue: string;
  createdAt: string;
}[] = [];

/**
 * GET /api/reports
 * ----------------
 * Returns all machine reports
 */
app.get("/api/reports", (_req, res) => {
  res.json(machineReports);
});

/**
 * POST /api/reports
 * -----------------
 * Submits a new machine report
 */
app.post("/api/reports", (req, res) => {
  const { machineName, location, issue } = req.body;

  if (!machineName || !location || !issue) {
    return res.status(400).json({ error: "Missing required fields" });
  }

  const report = {
    id: machineReports.length + 1,
    machineName,
    location,
    issue,
    createdAt: new Date().toISOString(),
  };

  machineReports.push(report);
  res.status(201).json(report);
});

/**
 * GET /api/rec-events
 * -------------------
 * Returns weekly Campus Recreation events scraped from UNCW's public page.
 * Uses in-memory caching to avoid frequent upstream requests.
 */
app.get("/api/rec-events", async (req, res) => {
  const weekOffsetRaw = req.query.weekOffset;
  const weekOffset =
    typeof weekOffsetRaw === "string" ? Number.parseInt(weekOffsetRaw, 10) : 0;

  if (!Number.isFinite(weekOffset)) {
    res.status(400).json({ error: "weekOffset must be a valid integer." });
    return;
  }

  const { start, end } = getWeekBounds(weekOffset);

  try {
    const cached = recEventsCache.get(weekOffset);
    const isCacheFresh =
      cached && Date.now() - cached.fetchedAtMs <= REC_EVENTS_TTL_MS;

    if (!isCacheFresh) {
      const events = await fetchRecEventsFromSource(weekOffset);
      recEventsCache.set(weekOffset, {
        fetchedAtMs: Date.now(),
        events,
      });
    }

    const latest = recEventsCache.get(weekOffset);
    const events = latest?.events ?? [];
    res.json({
      events,
      stale: false,
      fetchedAt: latest ? new Date(latest.fetchedAtMs).toISOString() : null,
      weekStart: start.toISOString(),
      weekEnd: end.toISOString(),
      sourceUrl: REC_EVENTS_SOURCE_URL,
    });
  } catch (error) {
    console.error(error);

    // Serve cached data if available so the page still works during upstream outages.
    const cached = recEventsCache.get(weekOffset);
    const cachedEvents = cached?.events ?? [];
    res.json({
      events: cachedEvents,
      stale: true,
      fetchedAt: cached ? new Date(cached.fetchedAtMs).toISOString() : null,
      weekStart: start.toISOString(),
      weekEnd: end.toISOString(),
      sourceUrl: REC_EVENTS_SOURCE_URL,
      error:
        error instanceof Error
          ? error.message
          : "Unable to refresh events from the source right now.",
    });
  }
});

/**
 * GET /api/facility-counts
 * ------------------------
 * Fetches live facility data from external API
 */
app.get("/api/facility-counts", async (_req, res) => {
  const apiKey = process.env.FACILITY_API_KEY;

  if (!apiKey) {
    console.warn(
      "FACILITY_API_KEY not configured; serving fallback facility data.",
    );
    return res.json(facilityFallbackData);
  }

  try {
    const response = await fetch(
      `https://goboardapi.azurewebsites.net/api/FacilityCount/GetCountsByAccount?AccountAPIKey=${encodeURIComponent(apiKey)}`,
    );

    if (!response.ok) {
      console.warn(
        `Facility API request failed with status ${response.status}; serving fallback data.`,
      );
      return res.json(facilityFallbackData);
    }

    const data = await response.json();
    res.json(data);
  } catch (err) {
    console.error(err);
    res.json(facilityFallbackData);
  }
});

/**
 * GET all users from database
 * (without passwordHash)
 */
app.get("/users", async (_req, res) => {
  const users = await prisma.user.findMany({
    select: userPublicSelect,
  });
  res.json(users);
});

/**
 * POST create a new user
 * (public helper route; prefer `/api/auth/register` for new accounts)
 */
/**
 * POST create a new user
 * (public helper route; prefer `/api/auth/register` for new accounts)
 */
app.post("/users", async (req, res) => {
  const {
    email,
    name,
    firstName,
    lastName,
    password,
  }: {
    email?: string;
    name?: string;
    firstName?: string;
    lastName?: string;
    password?: string;
  } = req.body;

  if (!email?.trim()) {
    res.status(400).json({ error: "Email is required." });
    return;
  }

  const fallbackName = name?.trim() || "User";
  const derivedFirstName = firstName?.trim() || fallbackName;
  const derivedLastName = lastName?.trim() || "User";
  const passwordHash = await bcrypt.hash(
    password ?? "temporary-password-placeholder",
    SALT_ROUNDS,
  );

  const user = await prisma.user.create({
    data: {
      email: email.trim().toLowerCase(),
      name: fallbackName,
      firstName: derivedFirstName,
      lastName: derivedLastName,
      passwordHash,
    }, // insert into database
    select: userPublicSelect,
  });

  res.json(user); // return created user
});

// POST create a new workout with exercises
// Temporary demo user creation so workouts can be saved
// before full authentication/user selection is implemented.
app.post("/api/workouts", async (req, res) => {
  try {
    const { name, exercises, userId, performedAt } = req.body;
    const normalizedUserId = Number(userId);

    if (!Number.isFinite(normalizedUserId)) {
      res.status(400).json({ error: "Valid userId is required." });
      return;
    }

    if (!name || !Array.isArray(exercises) || exercises.length === 0) {
      res.status(400).json({ error: "Missing required workout data." });
      return;
    }

    const user = await prisma.user.findUnique({
      where: { id: normalizedUserId },
      select: { id: true },
    });

    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    const parsedPerformedAt = performedAt ? new Date(performedAt) : new Date();
    if (Number.isNaN(parsedPerformedAt.getTime())) {
      res.status(400).json({ error: "Invalid performedAt date." });
      return;
    }

    const workout = await prisma.workout.create({
      data: {
        name,
        muscleGroup: "Mixed",
        userId: normalizedUserId,
        performedAt: parsedPerformedAt,
        exercises: {
          create: exercises.map(
            (exercise: {
              exerciseName: string;
              equipment: string;
              sets: string;
              reps: string;
            }) => ({
              exerciseName: exercise.exerciseName,
              equipment: exercise.equipment,
              sets: exercise.sets,
              reps: exercise.reps,
            }),
          ),
        },
      },
      include: {
        exercises: true,
      },
    });

    res.status(201).json(workout);
  } catch (error) {
    console.error("Error saving workout:", error);
    res.status(500).json({ error: "Failed to save workout." });
  }
});

// GET all workouts with exercises
app.get("/api/workouts", async (req, res) => {
  try {
    const userId = Number(req.query.userId);
    const workouts = await prisma.workout.findMany({
      where: Number.isFinite(userId) ? { userId } : {},
      include: {
        exercises: true,
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    res.json(workouts);
  } catch (error) {
    console.error("Error fetching workouts:", error);
    res.status(500).json({ error: "Failed to fetch workouts" });
  }
});

app.listen(port, () => {
  console.log(`Server running on http://localhost:${port}`); // server start message
});
