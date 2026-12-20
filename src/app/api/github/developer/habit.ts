export interface HabitEventActor {
  login?: string | null;
  display_login?: string | null;
}

export interface HabitEventInput {
  type?: string;
  created_at?: string;
  actor?: HabitEventActor | null;
}

export interface CodingHabitResult {
  title: string;
  iconName: string;
}

export const MIN_HABIT_EVENTS = 3;

export const DEFAULT_BOT_LOGINS: readonly string[] = [
  "dependabot",
  "dependabot-preview",
  "renovate",
  "github-actions",
  "greenkeeper",
  "snyk-bot",
  "mergify",
  "allcontributors",
];

/**
 * Resolves the effective set of lowercased bot actor logins from built-in defaults,
 * the optional `GITHUB_BOT_ACTORS` env var (comma-separated), and caller overrides.
 */
export function resolveBotLoginSet(extraBotLogins?: Iterable<string>): Set<string> {
  const set = new Set<string>(DEFAULT_BOT_LOGINS);

  const envList =
    typeof process !== "undefined" ? process.env?.GITHUB_BOT_ACTORS : undefined;
  if (envList) {
    for (const raw of envList.split(",")) {
      const normalized = raw.trim().toLowerCase();
      if (normalized) set.add(normalized);
    }
  }

  if (extraBotLogins) {
    for (const raw of extraBotLogins) {
      const normalized = raw.trim().toLowerCase();
      if (normalized) set.add(normalized);
    }
  }

  return set;
}

/**
 * Returns true if a GitHub event actor login represents an automated bot account
 * (either `[bot]` suffix or appearing on the configurable known-bot list).
 */
export function isBotActorLogin(
  login: string | null | undefined,
  botLogins?: Iterable<string>,
): boolean {
  if (!login || typeof login !== "string") return false;
  const normalized = login.trim().toLowerCase();
  if (!normalized) return false;
  if (normalized.endsWith("[bot]")) return true;
  return resolveBotLoginSet(botLogins).has(normalized);
}

/**
 * Excludes automated bot events while keeping human events and events without actor metadata.
 */
export function filterHumanEvents<T extends HabitEventInput>(
  events: T[],
  options: { botLogins?: Iterable<string> } = {},
): T[] {
  if (!Array.isArray(events)) return [];
  return events.filter((ev) => {
    const actorLogin = ev?.actor?.login ?? ev?.actor?.display_login;
    return !isBotActorLogin(actorLogin, options.botLogins);
  });
}

const LOCATION_TIMEZONE_HINTS: Array<[RegExp, string]> = [
  [/\b(india|bengaluru|bangalore|mumbai|delhi|hyderabad|pune|chennai)\b/i, "Asia/Kolkata"],
  [/\b(tokyo|japan|osaka)\b/i, "Asia/Tokyo"],
  [/\b(singapore)\b/i, "Asia/Singapore"],
  [/\b(london|uk|united kingdom|manchester)\b/i, "Europe/London"],
  [/\b(berlin|germany|munich|paris|france|amsterdam)\b/i, "Europe/Berlin"],
  [/\b(new york|nyc|boston|toronto|est|eastern)\b/i, "America/New_York"],
  [/\b(san francisco|seattle|los angeles|california|pst|pacific)\b/i, "America/Los_Angeles"],
  [/\b(chicago|austin|cst|central)\b/i, "America/Chicago"],
  [/\b(sydney|melbourne|australia)\b/i, "Australia/Sydney"],
];

export function isValidIanaTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function resolveDeveloperTimeZone(
  explicitTz?: string | null,
  location?: string | null,
): string {
  const trimmed = explicitTz?.trim();
  if (trimmed && isValidIanaTimeZone(trimmed)) {
    return trimmed;
  }
  if (location) {
    for (const [pattern, tz] of LOCATION_TIMEZONE_HINTS) {
      if (pattern.test(location)) {
        return tz;
      }
    }
  }
  return "UTC";
}

export function getLocalHourInTimeZone(dateInput: string | number | Date, timeZone: string): number {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) {
    return 0;
  }
  const safeTz = isValidIanaTimeZone(timeZone) ? timeZone : "UTC";
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: safeTz,
    hour: "numeric",
    hourCycle: "h23",
  }).formatToParts(date);
  const hourPart = parts.find((p) => p.type === "hour")?.value ?? "0";
  const hour = Number.parseInt(hourPart, 10);
  return Number.isFinite(hour) ? hour % 24 : 0;
}

export function detectCodingHabit(
  events: HabitEventInput[],
  options: { timeZone?: string; minEvents?: number; botLogins?: Iterable<string> } = {},
): CodingHabitResult {
  const timeZone = options.timeZone ?? "UTC";
  const minEvents = options.minEvents ?? MIN_HABIT_EVENTS;
  const humanEvents = filterHumanEvents(events, { botLogins: options.botLogins });

  let morning = 0;
  let afternoon = 0;
  let evening = 0;
  let night = 0;
  let counted = 0;

  for (const ev of humanEvents) {
    if (ev.type !== "PushEvent" && ev.type !== "CreateEvent") continue;
    if (!ev.created_at) continue;
    const parsed = new Date(ev.created_at);
    if (Number.isNaN(parsed.getTime())) continue;

    counted++;
    const hour = getLocalHourInTimeZone(parsed, timeZone);
    if (hour >= 5 && hour < 12) morning++;
    else if (hour >= 12 && hour < 18) afternoon++;
    else if (hour >= 18 && hour < 23) evening++;
    else night++;
  }

  if (counted < minEvents) {
    return { title: "Unknown", iconName: "HelpCircle" };
  }

  const max = Math.max(morning, afternoon, evening, night);
  if (max === night && night > 0) return { title: "Night Owl", iconName: "Moon" };
  if (max === morning && morning > 0) return { title: "Early Bird", iconName: "Sun" };
  if (max === evening && evening > 0) return { title: "Evening Coder", iconName: "Sunset" };
  if (max === afternoon && afternoon > 0) return { title: "Afternoon Coder", iconName: "Coffee" };
  return { title: "Consistent Coder", iconName: "Coffee" };
}
