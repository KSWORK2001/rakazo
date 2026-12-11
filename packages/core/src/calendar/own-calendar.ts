import type { OwnCalendarDraft, OwnCalendarEvent } from "@rakazo/contracts";

const pad = (value: number) => String(value).padStart(2, "0");

/** A local calendar date as `YYYY-MM-DD`. */
export function localDay(at: Date): string {
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}

function addDays(day: string, days: number): string {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  return localDay(new Date(year, month - 1, date + days));
}

/** The local day an event starts on, and whether it has ended. */
function startDay(event: OwnCalendarEvent): string {
  return event.allDay ? event.start : localDay(new Date(event.start));
}

/** Upcoming events grouped by the local day they fall on, today first. An event that started
 * earlier and is still going shows under today. Ended events are left out. */
export function ownCalendarDays(
  events: readonly OwnCalendarEvent[],
  now: Date,
): { day: string; events: OwnCalendarEvent[] }[] {
  const today = localDay(now);
  const days = new Map<string, OwnCalendarEvent[]>();
  for (const event of events) {
    const ended = event.allDay ? event.end <= today : Date.parse(event.end) <= now.getTime();
    if (ended) continue;
    const start = startDay(event);
    const day = start.localeCompare(today) < 0 ? today : start;
    days.set(day, [...(days.get(day) ?? []), event]);
  }
  return [...days.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, list]) => ({
      day,
      // All-day events lead their day.
      events: list.sort((a, b) => Number(b.allDay) - Number(a.allDay)),
    }));
}

/** The day a heading names: today, tomorrow, or the date itself. */
export function ownCalendarDayKind(day: string, now: Date): "today" | "tomorrow" | "later" {
  const today = localDay(now);
  if (day === today) return "today";
  return day === addDays(today, 1) ? "tomorrow" : "later";
}

/** A local `YYYY-MM-DD` as the Date of its midnight, for formatting. */
export function dayDate(day: string): Date {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  return new Date(year, month - 1, date);
}

/** What the add-event form holds, in local date and `HH:MM` time. */
export type OwnCalendarForm = {
  title: string;
  date: string;
  allDay: boolean;
  startTime: string;
  endTime: string;
  location: string;
};

export function ownCalendarForm(now: Date): OwnCalendarForm {
  const start = new Date(now);
  start.setMinutes(0, 0, 0);
  start.setHours(start.getHours() + 1);
  const end = new Date(start.getTime() + 60 * 60_000);
  return {
    title: "",
    date: localDay(start),
    allDay: false,
    startTime: `${pad(start.getHours())}:${pad(start.getMinutes())}`,
    endTime: `${pad(end.getHours())}:${pad(end.getMinutes())}`,
    location: "",
  };
}

/** The event the form describes in the device's time zone, or why it can't be saved. An end
 * at or before the start runs past midnight into the next day. */
export function ownCalendarDraft(
  form: OwnCalendarForm,
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
): OwnCalendarDraft | undefined {
  const title = form.title.trim();
  if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(form.date)) return undefined;
  const location = form.location.trim();
  const extra = location ? { location } : {};
  if (form.allDay)
    return {
      title,
      timing: { allDay: true, start: form.date, end: addDays(form.date, 1), timeZone },
      ...extra,
    };
  const start = new Date(`${form.date}T${form.startTime}`);
  const sameDayEnd = new Date(`${form.date}T${form.endTime}`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(sameDayEnd.getTime())) return undefined;
  const end =
    sameDayEnd > start ? sameDayEnd : new Date(`${addDays(form.date, 1)}T${form.endTime}`);
  return {
    title,
    timing: { allDay: false, start: start.toISOString(), end: end.toISOString(), timeZone },
    ...extra,
  };
}
