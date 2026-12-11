import { useLingui } from "@lingui/react/macro";
import type { OwnCalendarForm } from "@rakazo/core";
import { ownCalendarDraft, ownCalendarForm } from "@rakazo/core";
import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import { Alert, ScrollView } from "react-native";
import { cancelHeaderOptions } from "../components/native/sheet-header";
import {
  SettingsDateRow,
  settingsDateRowAvailable,
} from "../components/settings/settings-date-row";
import {
  SettingsGroup,
  SettingsInputRow,
  SettingsSwitch,
} from "../components/settings/settings-group";
import {
  SettingsTimeRow,
  settingsTimeRowAvailable,
} from "../components/settings/settings-time-row";
import { errorText } from "../lib/api/user-error";
import { useSideInsets } from "../lib/layout/side-insets";
import { useScreenHeader } from "../lib/navigation/screen-header";
import { rpcQuery, useSave } from "../lib/query/query";

export default function CalendarEventScreen() {
  const { t } = useLingui();
  const router = useRouter();
  const sideInsets = useSideInsets();
  const [form, setForm] = useState<OwnCalendarForm>(() => ownCalendarForm(new Date()));
  const set = (change: Partial<OwnCalendarForm>) => setForm((now) => ({ ...now, ...change }));
  const draft = ownCalendarDraft(form);
  const save = useSave({
    stale: [rpcQuery("calendar/upcoming", {}).queryKey],
    save: async (_input, send) => {
      if (draft) await send("calendar/create", draft);
    },
    onSaved: () => router.back(),
    onFailed: (cause) => Alert.alert(t`Could not add the event`, errorText(cause, t`Try again.`)),
    closesScreen: true,
  });
  useScreenHeader({
    action: {
      label: t`Add`,
      disabled: !draft,
      busy: save.pending,
      onPress: () => save.run(),
    },
  });
  const pickers = settingsDateRowAvailable() && settingsTimeRowAvailable();

  return (
    <>
      <Stack.Screen options={cancelHeaderOptions(t`Cancel`, () => router.back())} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={sideInsets}
        keyboardShouldPersistTaps="handled"
      >
        <SettingsGroup>
          <SettingsInputRow
            accessibilityLabel={t`Title`}
            placeholder={t`Title`}
            autoFocus
            value={form.title}
            maxLength={300}
            onChangeText={(title) => set({ title })}
          />
          <SettingsInputRow
            accessibilityLabel={t`Location`}
            placeholder={t`Location`}
            value={form.location}
            maxLength={500}
            onChangeText={(location) => set({ location })}
          />
        </SettingsGroup>
        <SettingsGroup>
          <SettingsSwitch
            label={t`All day`}
            value={form.allDay}
            onChange={(allDay) => set({ allDay })}
          />
          {pickers ? (
            <>
              <SettingsDateRow title={t`Date`} day={form.date} onChange={(date) => set({ date })} />
              {form.allDay ? null : (
                <>
                  <SettingsTimeRow
                    title={t`Starts`}
                    time={form.startTime}
                    onChange={(startTime) => set({ startTime })}
                  />
                  <SettingsTimeRow
                    title={t`Ends`}
                    time={form.endTime}
                    onChange={(endTime) => set({ endTime })}
                  />
                </>
              )}
            </>
          ) : (
            <>
              <SettingsInputRow
                accessibilityLabel={t`Date`}
                placeholder="YYYY-MM-DD"
                value={form.date}
                onChangeText={(date) => set({ date })}
              />
              {form.allDay ? null : (
                <>
                  <SettingsInputRow
                    accessibilityLabel={t`Starts`}
                    placeholder="HH:MM"
                    value={form.startTime}
                    onChangeText={(startTime) => set({ startTime })}
                  />
                  <SettingsInputRow
                    accessibilityLabel={t`Ends`}
                    placeholder="HH:MM"
                    value={form.endTime}
                    onChangeText={(endTime) => set({ endTime })}
                  />
                </>
              )}
            </>
          )}
        </SettingsGroup>
      </ScrollView>
    </>
  );
}
