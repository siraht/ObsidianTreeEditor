import type { ChecklistProfile, ProfileAssignment } from "./task-graph.ts";

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAY_SHORT = ["Sun", "M", "T", "W", "Th", "F", "Sat"];

interface FamilyDefinition {
  aggregate: string;
  days: number[];
  family: string;
  label: string;
  short: string;
  suffix: string;
  dayKeys: string[];
}

const FAMILIES: FamilyDefinition[] = [
  {
    aggregate: "weekday_opening",
    days: [1, 2, 3, 4, 5],
    family: "opening",
    label: "Weekdays Customer-Ready Opening",
    short: "WD Opening",
    suffix: "opening",
    dayKeys: ["monday", "tuesday", "wednesday", "thursday", "friday"],
  },
  {
    aggregate: "weekend_opening",
    days: [6, 0],
    family: "opening",
    label: "Weekend Full Opening",
    short: "WE Opening",
    suffix: "opening",
    dayKeys: ["saturday", "sunday"],
  },
  {
    aggregate: "weekday_7_9",
    days: [1, 2, 3, 4, 5],
    family: "opening",
    label: "Weekdays 7–9am",
    short: "WD 7–9",
    suffix: "7_9",
    dayKeys: ["monday", "tuesday", "wednesday", "thursday", "friday"],
  },
  {
    aggregate: "weekday_cleaning",
    days: [1, 2, 3, 4, 5],
    family: "cleaning",
    label: "Weekdays Cleaning",
    short: "M–F Cleaning",
    suffix: "cleaning",
    dayKeys: ["monday", "tuesday", "wednesday", "thursday", "friday"],
  },
  {
    aggregate: "weekday_reopen",
    days: [1, 2, 3, 4, 5],
    family: "reopening",
    label: "Weekdays Ready to Reopen",
    short: "M–F Reopen",
    suffix: "reopen",
    dayKeys: ["monday", "tuesday", "wednesday", "thursday", "friday"],
  },
  {
    aggregate: "daily_midday",
    days: [0, 1, 2, 3, 4, 5, 6],
    family: "midday",
    label: "Every Day Midday",
    short: "Midday",
    suffix: "midday",
    dayKeys: ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"],
  },
  {
    aggregate: "closing",
    days: [0, 1, 2, 3, 4, 5, 6],
    family: "closing",
    label: "Every Day Closing",
    short: "Closing",
    suffix: "closing",
    dayKeys: ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"],
  },
];

function dayNumber(day: string): number {
  return ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"].indexOf(day);
}

function dayLabel(family: FamilyDefinition, day: string): string {
  const name = DAY_NAMES[dayNumber(day)] ?? day;
  if (family.suffix === "opening" && family.aggregate === "weekday_opening") return `${name} Customer-Ready Opening`;
  if (family.suffix === "opening") return `${name} Full Opening`;
  if (family.suffix === "7_9") return `${name} 7–9am`;
  if (family.suffix === "reopen") return `${name} Ready to Reopen`;
  return `${name} ${family.suffix.slice(0, 1).toUpperCase()}${family.suffix.slice(1)}`;
}

function dayShort(family: FamilyDefinition, day: string): string {
  const short = DAY_SHORT[dayNumber(day)] ?? day;
  if (family.suffix === "7_9") return `${short} 7–9`;
  if (family.suffix === "reopen") return `${short} Reopen`;
  return `${short} ${family.suffix === "opening" ? "Opening" : family.suffix.slice(0, 1).toUpperCase() + family.suffix.slice(1)}`;
}

export const THIRD_SPACE_PROFILES: readonly ChecklistProfile[] = Object.freeze(
  FAMILIES.flatMap((family) => [
    {
      key: family.aggregate,
      path: `Checklists/${family.aggregate}.md`,
      label: family.label,
      shortLabel: family.short,
      family: family.family,
      days: [...family.days],
      inheritsFrom: null,
      configurationOnly: true,
    },
    ...family.dayKeys.map((day) => ({
      key: `${day}_${family.suffix}`,
      path: `Checklists/${day}_${family.suffix}.md`,
      label: dayLabel(family, day),
      shortLabel: dayShort(family, day),
      family: family.family,
      days: [dayNumber(day)],
      inheritsFrom: family.aggregate,
      configurationOnly: false,
    })),
  ]),
);

export function resolveAssignment(
  assignments: Readonly<Record<string, ProfileAssignment>>,
  profileKey: string,
  visited = new Set<string>(),
): ProfileAssignment {
  if (visited.has(profileKey)) return { included: false, order: null };
  const profile = THIRD_SPACE_PROFILES.find((candidate) => candidate.key === profileKey);
  const direct = assignments[profileKey];
  if (direct?.excluded === true) return { included: false, order: null, excluded: true };
  if (direct?.included === true) return { included: true, order: direct.order };
  if (profile?.inheritsFrom === null || profile?.inheritsFrom === undefined) {
    return { included: false, order: null };
  }
  const inherited = resolveAssignment(assignments, profile.inheritsFrom, new Set(visited).add(profileKey));
  return inherited.included
    ? { ...inherited, inherited: true }
    : { included: false, order: null, inherited: true };
}

