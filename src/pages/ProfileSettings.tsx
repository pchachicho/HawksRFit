import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTheme } from "../context/useTheme";
import type {
  FriendUser,
  ProfileVisibilitySetting,
  ThemeModeSetting,
  UserProfile,
  UserSettings,
} from "../models/settings.model";
import {
  changeUserPassword,
  fetchFriends,
  fetchUserProfile,
  fetchUserSettings,
  removeFriend,
  updateUserProfile,
  updateUserSettings,
} from "../services/settings.service";

type SectionStatus = { type: "success" | "error"; message: string };
type SectionStatusMap = Record<string, SectionStatus | undefined>;

const defaultSettingsDraft: Pick<
  UserSettings,
  | "themeMode"
  | "notificationsEmail"
  | "notificationsInApp"
  | "quietHoursEnabled"
  | "units"
  | "defaultWorkoutSplit"
  | "profileVisibility"
  | "allowFriendRequests"
  | "showEmailOnLeaderboard"
> = {
  themeMode: "DARK",
  notificationsEmail: true,
  notificationsInApp: true,
  quietHoursEnabled: false,
  units: "IMPERIAL",
  defaultWorkoutSplit: "Push/Pull/Legs",
  profileVisibility: "FRIENDS",
  allowFriendRequests: true,
  showEmailOnLeaderboard: false,
};

const defaultProfileDraft: Pick<
  UserProfile,
  "firstName" | "lastName" | "displayName" | "bio" | "email"
> = {
  firstName: "",
  lastName: "",
  displayName: null,
  bio: null,
  email: "",
};

type SettingsDraft = typeof defaultSettingsDraft;
type ProfileDraft = typeof defaultProfileDraft;

const toThemeContextMode = (mode: ThemeModeSetting): "dark" | "light" => {
  if (mode === "DARK") return "dark";
  if (mode === "LIGHT") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
};

export default function ProfileSettingsPage() {
  const navigate = useNavigate();
  const { setMode } = useTheme();

  const isLoggedIn = localStorage.getItem("isLoggedIn") === "true";
  const rawUserId = localStorage.getItem("userId");
  const parsedUserId = rawUserId ? Number.parseInt(rawUserId, 10) : Number.NaN;
  const userId = Number.isFinite(parsedUserId) ? parsedUserId : null;

  const [loading, setLoading] = useState(true);
  const [settingsDraft, setSettingsDraft] =
    useState<SettingsDraft>(defaultSettingsDraft);
  const [initialSettings, setInitialSettings] =
    useState<SettingsDraft>(defaultSettingsDraft);
  const [profileDraft, setProfileDraft] =
    useState<ProfileDraft>(defaultProfileDraft);
  const [initialProfile, setInitialProfile] =
    useState<ProfileDraft>(defaultProfileDraft);
  const [friends, setFriends] = useState<FriendUser[]>([]);
  const [statusBySection, setStatusBySection] = useState<SectionStatusMap>({});
  const [savingSection, setSavingSection] = useState<string | null>(null);
  const [passwordState, setPasswordState] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });

  useEffect(() => {
    if (!isLoggedIn || userId === null) {
      navigate("/login");
      return;
    }

    const loadData = async () => {
      setLoading(true);
      try {
        const [settings, profile, friendRows] = await Promise.all([
          fetchUserSettings(userId),
          fetchUserProfile(userId),
          fetchFriends(userId),
        ]);

        const normalizedSettings: SettingsDraft = {
          themeMode: settings.themeMode,
          notificationsEmail: settings.notificationsEmail,
          notificationsInApp: settings.notificationsInApp,
          quietHoursEnabled: settings.quietHoursEnabled,
          units: settings.units,
          defaultWorkoutSplit: settings.defaultWorkoutSplit,
          profileVisibility: settings.profileVisibility,
          allowFriendRequests: settings.allowFriendRequests,
          showEmailOnLeaderboard: settings.showEmailOnLeaderboard,
        };

        const normalizedProfile: ProfileDraft = {
          firstName: profile.firstName,
          lastName: profile.lastName,
          displayName: profile.displayName,
          bio: profile.bio,
          email: profile.email,
        };

        setSettingsDraft(normalizedSettings);
        setInitialSettings(normalizedSettings);
        setProfileDraft(normalizedProfile);
        setInitialProfile(normalizedProfile);
        setFriends(friendRows);
      } catch (error) {
        setStatusBySection((prev) => ({
          ...prev,
          global: {
            type: "error",
            message:
              error instanceof Error
                ? error.message
                : "Unable to load settings right now.",
          },
        }));
      } finally {
        setLoading(false);
      }
    };

    loadData().catch(() => {
      setLoading(false);
    });
  }, [isLoggedIn, navigate, userId]);

  const isProfileDirty = useMemo(
    () => JSON.stringify(profileDraft) !== JSON.stringify(initialProfile),
    [initialProfile, profileDraft],
  );

  const settingsDirtyKeys = useMemo(
    () =>
      Object.keys(settingsDraft).filter(
        (key) =>
          settingsDraft[key as keyof SettingsDraft] !==
          initialSettings[key as keyof SettingsDraft],
      ),
    [initialSettings, settingsDraft],
  );
  const hasUnsavedChanges =
    isProfileDirty ||
    settingsDirtyKeys.length > 0 ||
    Boolean(
      passwordState.currentPassword ||
      passwordState.newPassword ||
      passwordState.confirmPassword,
    );

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!hasUnsavedChanges) return;
      event.preventDefault();
      event.returnValue = "";
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasUnsavedChanges]);

  const setSectionStatus = (
    sectionId: string,
    type: "success" | "error",
    message: string,
  ) => {
    setStatusBySection((prev) => ({ ...prev, [sectionId]: { type, message } }));
  };

  const saveProfile = async () => {
    if (!isProfileDirty || userId === null) return;
    setSavingSection("account");

    try {
      const payload = (
        Object.keys(profileDraft) as Array<keyof ProfileDraft>
      ).reduce((acc, key) => {
        if (profileDraft[key] !== initialProfile[key]) {
          return { ...acc, [key]: profileDraft[key] };
        }
        return acc;
      }, {} as Partial<ProfileDraft>);

      if (Object.keys(payload).length === 0) {
        setSectionStatus(
          "account",
          "success",
          "Account settings are up to date.",
        );
        return;
      }

      const updated = await updateUserProfile(userId, payload);
      const normalized: ProfileDraft = {
        firstName: updated.firstName,
        lastName: updated.lastName,
        displayName: updated.displayName,
        bio: updated.bio,
        email: updated.email,
      };
      setProfileDraft(normalized);
      setInitialProfile(normalized);
      localStorage.setItem("firstName", updated.firstName);
      localStorage.setItem("lastName", updated.lastName);
      localStorage.setItem("loggedInEmail", updated.email);
      setSectionStatus("account", "success", "Account settings saved.");
    } catch (error) {
      setSectionStatus(
        "account",
        "error",
        error instanceof Error
          ? error.message
          : "Unable to save account settings.",
      );
    } finally {
      setSavingSection(null);
    }
  };

  const saveSettingsFields = async (
    sectionId: string,
    fields: Array<keyof SettingsDraft>,
    successMessage: string,
  ) => {
    if (userId === null) return;
    const payload = fields.reduce(
      (acc, field) => ({ ...acc, [field]: settingsDraft[field] }),
      {} as Partial<SettingsDraft>,
    );

    setSavingSection(sectionId);
    try {
      const updated = await updateUserSettings(userId, payload);
      const normalized: SettingsDraft = {
        themeMode: updated.themeMode,
        notificationsEmail: updated.notificationsEmail,
        notificationsInApp: updated.notificationsInApp,
        quietHoursEnabled: updated.quietHoursEnabled,
        units: updated.units,
        defaultWorkoutSplit: updated.defaultWorkoutSplit,
        profileVisibility: updated.profileVisibility,
        allowFriendRequests: updated.allowFriendRequests,
        showEmailOnLeaderboard: updated.showEmailOnLeaderboard,
      };

      setSettingsDraft(normalized);
      setInitialSettings(normalized);

      if (fields.includes("themeMode")) {
        setMode(toThemeContextMode(normalized.themeMode));
      }

      setSectionStatus(sectionId, "success", successMessage);
    } catch (error) {
      setSectionStatus(
        sectionId,
        "error",
        error instanceof Error ? error.message : "Unable to save settings.",
      );
    } finally {
      setSavingSection(null);
    }
  };

  const savePassword = async () => {
    if (userId === null) return;
    if (
      !passwordState.currentPassword &&
      !passwordState.newPassword &&
      !passwordState.confirmPassword
    ) {
      setSectionStatus(
        "security",
        "error",
        "Enter password fields before saving security settings.",
      );
      return;
    }

    setSavingSection("security");
    try {
      await changeUserPassword(
        userId,
        passwordState.currentPassword,
        passwordState.newPassword,
        passwordState.confirmPassword,
      );
      setPasswordState({
        currentPassword: "",
        newPassword: "",
        confirmPassword: "",
      });
      setSectionStatus("security", "success", "Password updated.");
    } catch (error) {
      setSectionStatus(
        "security",
        "error",
        error instanceof Error ? error.message : "Unable to change password.",
      );
    } finally {
      setSavingSection(null);
    }
  };

  const saveAll = async () => {
    if (userId === null) return;
    setSavingSection("all");
    try {
      if (isProfileDirty) {
        await saveProfile();
      }
      if (settingsDirtyKeys.length > 0) {
        await saveSettingsFields(
          "all",
          settingsDirtyKeys as Array<keyof SettingsDraft>,
          "All settings saved.",
        );
      }
      if (
        passwordState.currentPassword ||
        passwordState.newPassword ||
        passwordState.confirmPassword
      ) {
        await savePassword();
      }
      if (!isProfileDirty && settingsDirtyKeys.length === 0) {
        setSectionStatus("all", "success", "Everything is already up to date.");
      }
    } finally {
      setSavingSection(null);
    }
  };

  const handleRemoveFriend = async (friendId: number) => {
    if (userId === null) return;
    setSavingSection(`friend-${friendId}`);
    try {
      await removeFriend(userId, friendId);
      setFriends((prev) => prev.filter((friend) => friend.id !== friendId));
      setSectionStatus("social", "success", "Friend removed.");
    } catch (error) {
      setSectionStatus(
        "social",
        "error",
        error instanceof Error ? error.message : "Unable to remove friend.",
      );
    } finally {
      setSavingSection(null);
    }
  };

  const isSectionDirty = (fields: Array<keyof SettingsDraft>) =>
    fields.some((field) => settingsDraft[field] !== initialSettings[field]);

  if (loading) {
    return (
      <main className="app-shell">
        <div className="app-container uncw-card p-8">
          <h2 className="app-title">Settings</h2>
          <p className="app-subtitle">Loading your settings...</p>
        </div>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <div className="app-container space-y-6">
        <section className="uncw-card p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="app-title">Settings</h2>
              <p className="app-subtitle">
                Manage account, privacy, appearance, workout preferences, and
                social controls.
              </p>
            </div>
            <button
              type="button"
              onClick={saveAll}
              className="uncw-btn-primary"
              disabled={savingSection === "all"}
            >
              {savingSection === "all" ? "Saving..." : "Save all"}
            </button>
          </div>
          {statusBySection.global && (
            <p className="mt-3 text-sm text-red-400">
              {statusBySection.global.message}
            </p>
          )}
          {statusBySection.all && (
            <p
              className={`mt-3 text-sm ${statusBySection.all.type === "error" ? "text-red-400" : "text-[var(--uncw-teal)]"}`}
            >
              {statusBySection.all.message}
            </p>
          )}
        </section>

        <section className="uncw-card p-6">
          <div className="flex items-center justify-between">
            <h3 className="text-xl font-semibold text-[var(--uncw-text)]">
              Account & Profile
            </h3>
            <button
              type="button"
              onClick={saveProfile}
              className="uncw-btn-primary"
              disabled={!isProfileDirty || savingSection === "account"}
            >
              {savingSection === "account" ? "Saving..." : "Save section"}
            </button>
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <label className="text-sm text-[var(--uncw-text)]">
              First name
              <input
                className="uncw-input"
                value={profileDraft.firstName}
                onChange={(event) =>
                  setProfileDraft((prev) => ({
                    ...prev,
                    firstName: event.target.value,
                  }))
                }
              />
            </label>
            <label className="text-sm text-[var(--uncw-text)]">
              Last name
              <input
                className="uncw-input"
                value={profileDraft.lastName}
                onChange={(event) =>
                  setProfileDraft((prev) => ({
                    ...prev,
                    lastName: event.target.value,
                  }))
                }
              />
            </label>
            <label className="text-sm text-[var(--uncw-text)]">
              Display name
              <input
                className="uncw-input"
                value={profileDraft.displayName ?? ""}
                onChange={(event) =>
                  setProfileDraft((prev) => ({
                    ...prev,
                    displayName: event.target.value,
                  }))
                }
              />
            </label>
            <label className="text-sm text-[var(--uncw-text)]">
              Email
              <input
                className="uncw-input"
                value={profileDraft.email}
                onChange={(event) =>
                  setProfileDraft((prev) => ({
                    ...prev,
                    email: event.target.value,
                  }))
                }
              />
            </label>
          </div>
          {statusBySection.account && (
            <p
              className={`mt-3 text-sm ${statusBySection.account.type === "error" ? "text-red-400" : "text-[var(--uncw-teal)]"}`}
            >
              {statusBySection.account.message}
            </p>
          )}
        </section>

        <section className="uncw-card p-6">
          <div className="flex items-center justify-between">
            <h3 className="text-xl font-semibold text-[var(--uncw-text)]">
              Privacy & Security
            </h3>
            <button
              type="button"
              onClick={() =>
                saveSettingsFields(
                  "privacy",
                  [
                    "profileVisibility",
                    "allowFriendRequests",
                    "showEmailOnLeaderboard",
                  ],
                  "Privacy settings saved.",
                )
              }
              className="uncw-btn-primary"
              disabled={
                !isSectionDirty([
                  "profileVisibility",
                  "allowFriendRequests",
                  "showEmailOnLeaderboard",
                ]) || savingSection === "privacy"
              }
            >
              {savingSection === "privacy" ? "Saving..." : "Save section"}
            </button>
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <label className="text-sm text-[var(--uncw-text)]">
              Profile visibility
              <select
                className="uncw-input"
                value={settingsDraft.profileVisibility}
                onChange={(event) =>
                  setSettingsDraft((prev) => ({
                    ...prev,
                    profileVisibility: event.target
                      .value as ProfileVisibilitySetting,
                  }))
                }
              >
                <option value="PUBLIC">Public</option>
                <option value="FRIENDS">Friends only</option>
                <option value="PRIVATE">Private</option>
              </select>
            </label>
            <label className="flex items-center gap-2 rounded-xl border border-[var(--uncw-border)] bg-[var(--uncw-surface-soft)] px-3 py-3 text-sm text-[var(--uncw-text)]">
              <input
                type="checkbox"
                checked={settingsDraft.allowFriendRequests}
                onChange={(event) =>
                  setSettingsDraft((prev) => ({
                    ...prev,
                    allowFriendRequests: event.target.checked,
                  }))
                }
              />
              Allow friend requests
            </label>
            <label className="flex items-center gap-2 rounded-xl border border-[var(--uncw-border)] bg-[var(--uncw-surface-soft)] px-3 py-3 text-sm text-[var(--uncw-text)]">
              <input
                type="checkbox"
                checked={settingsDraft.showEmailOnLeaderboard}
                onChange={(event) =>
                  setSettingsDraft((prev) => ({
                    ...prev,
                    showEmailOnLeaderboard: event.target.checked,
                  }))
                }
              />
              Show email on leaderboard
            </label>
          </div>

          <div className="mt-6 rounded-xl border border-[var(--uncw-border)] bg-[var(--uncw-surface-soft)] p-4">
            <h4 className="font-semibold text-[var(--uncw-text)]">
              Change password
            </h4>
            <div className="mt-3 grid gap-3 md:grid-cols-3">
              <input
                type="password"
                className="uncw-input"
                placeholder="Current password"
                value={passwordState.currentPassword}
                onChange={(event) =>
                  setPasswordState((prev) => ({
                    ...prev,
                    currentPassword: event.target.value,
                  }))
                }
              />
              <input
                type="password"
                className="uncw-input"
                placeholder="New password"
                value={passwordState.newPassword}
                onChange={(event) =>
                  setPasswordState((prev) => ({
                    ...prev,
                    newPassword: event.target.value,
                  }))
                }
              />
              <input
                type="password"
                className="uncw-input"
                placeholder="Confirm new password"
                value={passwordState.confirmPassword}
                onChange={(event) =>
                  setPasswordState((prev) => ({
                    ...prev,
                    confirmPassword: event.target.value,
                  }))
                }
              />
            </div>
            <button
              type="button"
              onClick={savePassword}
              className="uncw-btn-primary mt-3"
              disabled={savingSection === "security"}
            >
              {savingSection === "security" ? "Saving..." : "Update password"}
            </button>
            {statusBySection.security && (
              <p
                className={`mt-2 text-sm ${statusBySection.security.type === "error" ? "text-red-400" : "text-[var(--uncw-teal)]"}`}
              >
                {statusBySection.security.message}
              </p>
            )}
          </div>
          {statusBySection.privacy && (
            <p
              className={`mt-3 text-sm ${statusBySection.privacy.type === "error" ? "text-red-400" : "text-[var(--uncw-teal)]"}`}
            >
              {statusBySection.privacy.message}
            </p>
          )}
        </section>

        <section className="uncw-card p-6">
          <div className="flex items-center justify-between">
            <h3 className="text-xl font-semibold text-[var(--uncw-text)]">
              Appearance & Accessibility
            </h3>
            <button
              type="button"
              onClick={() =>
                saveSettingsFields(
                  "appearance",
                  ["themeMode"],
                  "Appearance settings saved.",
                )
              }
              className="uncw-btn-primary"
              disabled={
                !isSectionDirty(["themeMode"]) || savingSection === "appearance"
              }
            >
              {savingSection === "appearance" ? "Saving..." : "Save section"}
            </button>
          </div>
          <div className="mt-4">
            <label className="text-sm text-[var(--uncw-text)]">
              Theme mode
              <select
                className="uncw-input mt-1 max-w-sm"
                value={settingsDraft.themeMode}
                onChange={(event) =>
                  setSettingsDraft((prev) => ({
                    ...prev,
                    themeMode: event.target.value as ThemeModeSetting,
                  }))
                }
              >
                <option value="LIGHT">Light</option>
                <option value="DARK">Dark</option>
                <option value="SYSTEM">System</option>
              </select>
            </label>
          </div>
          {statusBySection.appearance && (
            <p
              className={`mt-3 text-sm ${statusBySection.appearance.type === "error" ? "text-red-400" : "text-[var(--uncw-teal)]"}`}
            >
              {statusBySection.appearance.message}
            </p>
          )}
        </section>

        <section className="uncw-card p-6">
          <div className="flex items-center justify-between">
            <h3 className="text-xl font-semibold text-[var(--uncw-text)]">
              Workout Preferences
            </h3>
            <button
              type="button"
              onClick={() =>
                saveSettingsFields(
                  "workout",
                  ["defaultWorkoutSplit"],
                  "Workout preferences saved.",
                )
              }
              className="uncw-btn-primary"
              disabled={
                !isSectionDirty(["defaultWorkoutSplit"]) ||
                savingSection === "workout"
              }
            >
              {savingSection === "workout" ? "Saving..." : "Save section"}
            </button>
          </div>
          <div className="mt-4 grid gap-4">
            <label className="text-sm text-[var(--uncw-text)]">
              Default workout split
              <input
                className="uncw-input"
                value={settingsDraft.defaultWorkoutSplit}
                onChange={(event) =>
                  setSettingsDraft((prev) => ({
                    ...prev,
                    defaultWorkoutSplit: event.target.value,
                  }))
                }
              />
            </label>
          </div>
          {statusBySection.workout && (
            <p
              className={`mt-3 text-sm ${statusBySection.workout.type === "error" ? "text-red-400" : "text-[var(--uncw-teal)]"}`}
            >
              {statusBySection.workout.message}
            </p>
          )}
        </section>

        <section className="uncw-card p-6">
          <h3 className="text-xl font-semibold text-[var(--uncw-text)]">
            Social Controls
          </h3>
          <p className="mt-1 text-sm text-[var(--uncw-text-muted)]">
            Manage your friends and connection controls.
          </p>
          <div className="mt-4 space-y-3">
            {friends.length === 0 && (
              <p className="text-sm text-[var(--uncw-text-muted)]">
                No friends added yet.
              </p>
            )}
            {friends.map((friend) => (
              <div
                key={friend.id}
                className="flex items-center justify-between rounded-xl border border-[var(--uncw-card-border)] bg-[var(--uncw-card-bg)] px-4 py-3"
              >
                <div>
                  <p className="font-medium text-[var(--uncw-text)]">
                    {friend.firstName} {friend.lastName}
                  </p>
                  <p className="mt-1 text-sm text-[var(--uncw-text-muted)]">
                    {friend.email}
                  </p>
                </div>
                <button
                  type="button"
                  className="rounded-lg px-3 py-2 text-sm font-semibold text-red-400 transition hover:bg-red-500/10"
                  onClick={() => handleRemoveFriend(friend.id)}
                  disabled={savingSection === `friend-${friend.id}`}
                >
                  {savingSection === `friend-${friend.id}`
                    ? "Removing..."
                    : "Remove"}
                </button>
              </div>
            ))}
          </div>
          {statusBySection.social && (
            <p
              className={`mt-3 text-sm ${statusBySection.social.type === "error" ? "text-red-400" : "text-[var(--uncw-teal)]"}`}
            >
              {statusBySection.social.message}
            </p>
          )}
        </section>
      </div>
    </main>
  );
}
