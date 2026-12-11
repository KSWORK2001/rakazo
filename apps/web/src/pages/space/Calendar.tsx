import { Trans, useLingui } from "@lingui/react/macro";
import type { OwnCalendarEvent, OwnCalendarSync } from "@rakazo/contracts";
import type { OwnCalendarForm } from "@rakazo/core";
import {
  dayDate,
  ownCalendarDayKind,
  ownCalendarDays,
  ownCalendarDraft,
  ownCalendarForm,
} from "@rakazo/core";
import {
  Button,
  buttonVariants,
  Checkbox,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Empty,
  EmptyDescription,
  Field,
  FieldGroup,
  FieldLabel,
  Input,
  SectionHeading,
  Spinner,
  toast,
} from "@rakazo/ui-web";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, Plus } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Link } from "react-router-dom";
import { IconTooltip } from "../../components/IconTooltip";
import { Notice } from "../../components/Notice";
import { WindowChrome } from "../../components/WindowChrome";
import { formatRelativeTime } from "../../lib/locale/relative-time";
import { desktopBridge } from "../../lib/platform/desktop";
import { followStream } from "../../lib/query/follow-stream";
import { useSave, useSpaceQueries } from "../../lib/query/query";
import { spaceChanged } from "../../lib/query/space-changes";
import { errorText } from "../../lib/query/user-error";

export function CalendarPage() {
  const { t } = useLingui();
  const queries = useSpaceQueries();
  const upcoming = useQuery({
    ...queries.calendar.upcoming.queryOptions({ input: {} }),
    refetchOnWindowFocus: "always",
  });
  const queryClient = useQueryClient();
  // Pages outside the chat shell follow their own signals.
  useEffect(
    () =>
      followStream(
        (signal) => queries.notifications.subscribe.call(undefined, { signal }),
        (frame) => {
          if (frame.type === "calendar") void spaceChanged("calendar", queryClient);
        },
      ),
    [queryClient, queries],
  );
  const [adding, setAdding] = useState(false);
  const now = new Date();
  const days = ownCalendarDays(upcoming.data?.events ?? [], now);

  return (
    <div className="flex h-full min-w-0 flex-col overflow-hidden bg-background text-foreground">
      <header className="app-drag flex items-center gap-2 border-b px-3 py-3 sm:px-4">
        {desktopBridge() ? <WindowChrome /> : null}
        <div className="flex min-w-0 flex-1 items-center gap-1 font-medium">
          <IconTooltip label={t`Back`}>
            <Link
              to="/app"
              aria-label={t`Back`}
              className={buttonVariants({
                variant: "ghost",
                size: "icon",
                className: "app-no-drag text-muted-foreground",
              })}
            >
              <ChevronLeft />
            </Link>
          </IconTooltip>
          <h1>
            <Trans>Calendar</Trans>
          </h1>
        </div>
        <Button className="app-no-drag" onClick={() => setAdding(true)}>
          <Plus />
          <Trans>Add event</Trans>
        </Button>
      </header>
      <main className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-5">
          {upcoming.data ? <SyncState sync={upcoming.data.sync} /> : null}
          {upcoming.error ? <Notice tone="error">{errorText(upcoming.error)}</Notice> : null}
          {upcoming.isPending ? (
            <Spinner className="mx-auto" />
          ) : days.length === 0 && upcoming.data ? (
            <Empty>
              <EmptyDescription>
                <Trans>No upcoming events.</Trans>
              </EmptyDescription>
            </Empty>
          ) : (
            days.map(({ day, events }) => (
              <section key={day} aria-label={dayLabel(day, now)}>
                <SectionHeading as="h2" variant="label" className="mb-1">
                  {dayLabel(day, now)}
                </SectionHeading>
                <ul className="divide-y">
                  {events.map((event) => (
                    <EventRow key={event.id} event={event} />
                  ))}
                </ul>
              </section>
            ))
          )}
        </div>
      </main>
      <AddEventDialog open={adding} onClose={() => setAdding(false)} />
    </div>
  );

  function dayLabel(day: string, at: Date) {
    const kind = ownCalendarDayKind(day, at);
    if (kind === "today") return t`Today`;
    if (kind === "tomorrow") return t`Tomorrow`;
    return new Intl.DateTimeFormat(undefined, {
      weekday: "long",
      month: "long",
      day: "numeric",
    }).format(dayDate(day));
  }
}

function SyncState({ sync }: { sync: OwnCalendarSync }) {
  const { t } = useLingui();
  if (sync.error) return <Notice tone="warning">{sync.error}</Notice>;
  if (!sync.linked)
    return (
      <p className="text-sm text-muted-foreground">
        <Trans>Not synced. Connect a calendar app, such as Echo, from Apps to sync.</Trans>
      </p>
    );
  const app = sync.appName ?? t`the calendar app`;
  return (
    <div className="text-sm text-muted-foreground">
      <p>
        {sync.syncedAt
          ? t`Synced with ${app} ${formatRelativeTime(new Date(sync.syncedAt).toISOString())}`
          : t`Syncing with ${app}…`}
      </p>
      {sync.writable ? null : <p>{t`New events stay here until ${app} allows adding events.`}</p>}
    </div>
  );
}

function EventRow({ event }: { event: OwnCalendarEvent }) {
  const { t } = useLingui();
  const time = event.allDay
    ? t`All day`
    : new Intl.DateTimeFormat(undefined, { timeStyle: "short" }).formatRange(
        new Date(event.start),
        new Date(event.end),
      );
  return (
    <li className="flex items-baseline gap-4 py-2.5">
      <span className="w-32 shrink-0 text-sm text-muted-foreground tabular-nums">{time}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate">{event.title}</p>
        {event.location ? (
          <p className="truncate text-sm text-muted-foreground">{event.location}</p>
        ) : null}
      </div>
      {event.pending ? (
        <span className="shrink-0 text-xs text-muted-foreground">
          <Trans>Not synced yet</Trans>
        </span>
      ) : null}
    </li>
  );
}

function AddEventDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useLingui();
  const id = useId();
  const queries = useSpaceQueries();
  const [form, setForm] = useState<OwnCalendarForm>(() => ownCalendarForm(new Date()));
  const set = (change: Partial<OwnCalendarForm>) => setForm((now) => ({ ...now, ...change }));
  const draft = ownCalendarDraft(form);
  const saving = useSave({
    save: async (_input, rpc) => {
      if (draft) await rpc.calendar.create(draft);
    },
    stale: [queries.calendar.upcoming.key()],
    failed: t`Couldn't add the event.`,
    onSaved: () => {
      toast.success(t`Event added`);
      setForm(ownCalendarForm(new Date()));
      onClose();
    },
    closesScreen: true,
  });
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            <Trans>Add event</Trans>
          </DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (draft && !saving.pending) saving.run();
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor={`${id}-title`}>
                <Trans>Title</Trans>
              </FieldLabel>
              <Input
                id={`${id}-title`}
                value={form.title}
                onChange={(event) => set({ title: event.target.value })}
                maxLength={300}
                required
                autoFocus
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-date`}>
                <Trans>Date</Trans>
              </FieldLabel>
              <Input
                id={`${id}-date`}
                type="date"
                value={form.date}
                onChange={(event) => set({ date: event.target.value })}
                required
              />
            </Field>
            <Field orientation="horizontal">
              <Checkbox
                id={`${id}-all-day`}
                checked={form.allDay}
                onCheckedChange={(checked) => set({ allDay: checked === true })}
              />
              <FieldLabel htmlFor={`${id}-all-day`}>
                <Trans>All day</Trans>
              </FieldLabel>
            </Field>
            {form.allDay ? null : (
              <div className="grid grid-cols-2 gap-3">
                <Field>
                  <FieldLabel htmlFor={`${id}-start`}>
                    <Trans>Starts</Trans>
                  </FieldLabel>
                  <Input
                    id={`${id}-start`}
                    type="time"
                    value={form.startTime}
                    onChange={(event) => set({ startTime: event.target.value })}
                    required
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor={`${id}-end`}>
                    <Trans>Ends</Trans>
                  </FieldLabel>
                  <Input
                    id={`${id}-end`}
                    type="time"
                    value={form.endTime}
                    onChange={(event) => set({ endTime: event.target.value })}
                    required
                  />
                </Field>
              </div>
            )}
            <Field>
              <FieldLabel htmlFor={`${id}-location`}>
                <Trans>Location</Trans>
              </FieldLabel>
              <Input
                id={`${id}-location`}
                value={form.location}
                onChange={(event) => set({ location: event.target.value })}
                maxLength={500}
              />
            </Field>
            <Button type="submit" disabled={!draft || saving.pending}>
              <Trans>Add event</Trans>
            </Button>
          </FieldGroup>
        </form>
      </DialogContent>
    </Dialog>
  );
}
