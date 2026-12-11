import { useLingui } from "@lingui/react/macro";
import type { OwnCalendarSync } from "@rakazo/contracts";
import { dayDate, ownCalendarDayKind, ownCalendarDays } from "@rakazo/core";
import { useIsFocused, useRouter } from "expo-router";
import { ActivityIndicator, ScrollView } from "react-native";
import { SettingsFooter, SettingsGroup, SettingsRow } from "../components/settings/settings-group";
import { useSpaceChanges } from "../lib/api/roster-signals";
import { useDateLocale } from "../lib/i18n/i18n";
import { useSideInsets } from "../lib/layout/side-insets";
import { useScreenHeader } from "../lib/navigation/screen-header";
import { rpcQuery } from "../lib/query/query";
import { useScreenQuery } from "../lib/query/screen-query";

export default function CalendarScreen() {
  const { t } = useLingui();
  const router = useRouter();
  const dateLocale = useDateLocale();
  const sideInsets = useSideInsets();
  const { data, error, refetch } = useScreenQuery(rpcQuery("calendar/upcoming", {}));
  useSpaceChanges("calendar", () => refetch({ cancelRefetch: false }), useIsFocused());
  useScreenHeader({
    title: t`Calendar`,
    action: { label: t`Add`, onPress: () => router.push("/calendar-event") },
  });
  const now = new Date();
  const days = ownCalendarDays(data?.events ?? [], now);
  const time = new Intl.DateTimeFormat(dateLocale, { timeStyle: "short" });
  const dayLabel = (day: string) => {
    const kind = ownCalendarDayKind(day, now);
    if (kind === "today") return t`Today`;
    if (kind === "tomorrow") return t`Tomorrow`;
    return dayDate(day).toLocaleDateString(dateLocale, {
      weekday: "long",
      month: "long",
      day: "numeric",
    });
  };

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={sideInsets}>
      {error ? (
        <SettingsGroup label={t`Could not load calendar`}>
          <SettingsRow title={t`Try again`} onPress={() => void refetch()} />
        </SettingsGroup>
      ) : !data ? (
        <ActivityIndicator />
      ) : (
        <>
          {days.length === 0 ? (
            <SettingsGroup>
              <SettingsRow title={t`No upcoming events`} />
            </SettingsGroup>
          ) : (
            days.map(({ day, events }) => (
              <SettingsGroup key={day} label={dayLabel(day)}>
                {events.map((event) => (
                  <SettingsRow
                    key={event.id}
                    title={event.title}
                    detail={[
                      event.allDay
                        ? t`All day`
                        : time.formatRange(new Date(event.start), new Date(event.end)),
                      event.location,
                    ]
                      .filter(Boolean)
                      .join("\n")}
                    value={event.pending ? t`Not synced yet` : undefined}
                  />
                ))}
              </SettingsGroup>
            ))
          )}
          <SyncFooter sync={data.sync} />
        </>
      )}
    </ScrollView>
  );
}

function SyncFooter({ sync }: { sync: OwnCalendarSync }) {
  const { t } = useLingui();
  if (sync.error) return <SettingsFooter>{sync.error}</SettingsFooter>;
  if (!sync.linked)
    return (
      <SettingsFooter>{t`Not synced. Connect a calendar app, such as Echo, from Apps to sync.`}</SettingsFooter>
    );
  const app = sync.appName ?? t`the calendar app`;
  return (
    <SettingsFooter>
      {sync.writable
        ? t`Synced with ${app}.`
        : t`Synced with ${app}. New events stay here until ${app} allows adding events.`}
    </SettingsFooter>
  );
}
