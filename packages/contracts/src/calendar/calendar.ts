import { oc } from "@orpc/contract";
import { z } from "zod";
import { EventDraft } from "../personal-calendar/personal-calendar.js";

/** An event in the person's own calendar. Timed events use offset ISO timestamps; all-day events
 * use dates with an exclusive end. */
export const OwnCalendarEvent = z.object({
  id: z.string(),
  title: z.string(),
  start: z.string(),
  end: z.string(),
  allDay: z.boolean(),
  timeZone: z.string().optional(),
  location: z.string().optional(),
  notes: z.string().optional(),
  url: z.string().optional(),
  /** Made here and not yet in the linked calendar app. */
  pending: z.boolean(),
});
export type OwnCalendarEvent = z.infer<typeof OwnCalendarEvent>;

/** The connected app the calendar syncs with, and how the last sync went. */
export const OwnCalendarSync = z.object({
  linked: z.boolean(),
  /** The linked app's name as the person saved it. */
  appName: z.string().optional(),
  /** The linked app accepts new events. */
  writable: z.boolean(),
  syncedAt: z.number().optional(),
  error: z.string().optional(),
});
export type OwnCalendarSync = z.infer<typeof OwnCalendarSync>;

export const OwnCalendarDraft = EventDraft.omit({ recurrence: true });
export type OwnCalendarDraft = z.infer<typeof OwnCalendarDraft>;

export const calendarRpc = {
  calendar: {
    upcoming: oc
      .input(z.object({}))
      .output(z.object({ events: z.array(OwnCalendarEvent), sync: OwnCalendarSync })),
    create: oc.input(OwnCalendarDraft).output(OwnCalendarEvent),
  },
};
