import { ClientError } from "@rakazo/core";
import type { RouterContext } from "../routes/context.js";

export function calendarRoutes({ authed, deps }: RouterContext) {
  function requireCalendar() {
    if (!deps.ownCalendar) throw new ClientError("NOT_FOUND", "The calendar is unavailable.");
    return deps.ownCalendar;
  }
  const scopeOf = ({ actor }: { actor: { userId: string; spaceId: string } }) => ({
    spaceId: actor.spaceId,
    userId: actor.userId,
  });
  return {
    calendar: {
      upcoming: authed.calendar.upcoming.handler(({ context }) =>
        requireCalendar().upcoming(scopeOf(context)),
      ),
      create: authed.calendar.create.handler(({ input, context }) =>
        requireCalendar().create(scopeOf(context), input),
      ),
    },
  };
}
