import type { OwnCalendarEvent } from "@rakazo/contracts";
import { describe, expect, it } from "vitest";
import { localDay, ownCalendarDays, ownCalendarDraft } from "./own-calendar.js";

const event = (id: string, start: string, end: string, allDay = false): OwnCalendarEvent => ({
  id,
  title: id,
  start,
  end,
  allDay,
  pending: false,
});

describe("ownCalendarDays", () => {
  it("groups by local day, keeps ongoing events under today and drops ended ones", () => {
    const now = new Date(2026, 11, 14, 12, 0);
    const today = localDay(now);
    const tomorrow = localDay(new Date(2026, 11, 15));
    const days = ownCalendarDays(
      [
        event(
          "ended",
          new Date(2026, 11, 14, 9).toISOString(),
          new Date(2026, 11, 14, 10).toISOString(),
        ),
        event(
          "ongoing",
          new Date(2026, 11, 13, 22).toISOString(),
          new Date(2026, 11, 14, 13).toISOString(),
        ),
        event(
          "tomorrow",
          new Date(2026, 11, 15, 9).toISOString(),
          new Date(2026, 11, 15, 10).toISOString(),
        ),
        event("holiday", tomorrow, localDay(new Date(2026, 11, 16)), true),
      ],
      now,
    );
    expect(days.map(({ day, events }) => [day, events.map(({ id }) => id)])).toEqual([
      [today, ["ongoing"]],
      [tomorrow, ["holiday", "tomorrow"]],
    ]);
  });
});

describe("ownCalendarDraft", () => {
  const form = {
    title: " Dentist ",
    date: "2026-12-14",
    allDay: false,
    startTime: "23:00",
    endTime: "00:30",
    location: "",
  };

  it("runs an end before the start into the next day", () => {
    const draft = ownCalendarDraft(form, "Europe/Paris");
    expect(draft?.title).toBe("Dentist");
    expect(draft?.timing.allDay).toBe(false);
    expect(Date.parse(draft?.timing.end ?? "") - Date.parse(draft?.timing.start ?? "")).toBe(
      90 * 60_000,
    );
    expect(draft).not.toHaveProperty("location");
  });

  it("makes an all-day event end the next day, exclusive", () => {
    expect(ownCalendarDraft({ ...form, allDay: true }, "Europe/Paris")?.timing).toEqual({
      allDay: true,
      start: "2026-12-14",
      end: "2026-12-15",
      timeZone: "Europe/Paris",
    });
  });

  it("refuses an event with no title", () => {
    expect(ownCalendarDraft({ ...form, title: "  " })).toBeUndefined();
  });
});
