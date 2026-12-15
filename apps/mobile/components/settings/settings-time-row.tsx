import { lazy, Suspense, useState } from "react";
import { Platform } from "react-native";
import { useDateLocale } from "../../lib/i18n/i18n";
import { dateOfTime } from "../../lib/native/calendar-day";
import { isComposeViewAvailable } from "../../lib/native/compose-available";
import { SettingsRow } from "./settings-group";
import type { SettingsTimeRowProps } from "./settings-time-row-props";

const ComposeTimeDialog = lazy(() => import("./settings-time-dialog-compose"));

export function settingsTimeRowAvailable(): boolean {
  return (
    Platform.OS === "android" &&
    isComposeViewAvailable("HostView") &&
    isComposeViewAvailable("TimePickerDialogView")
  );
}

export function SettingsTimeRow({ title, time, onChange }: SettingsTimeRowProps) {
  const dateLocale = useDateLocale();
  const [open, setOpen] = useState(false);
  const shown = dateOfTime(time).toLocaleTimeString(dateLocale, { timeStyle: "short" });
  return (
    <>
      <SettingsRow title={title} value={shown} onPress={() => setOpen(true)} />
      {open ? (
        <Suspense fallback={null}>
          <ComposeTimeDialog
            time={time}
            onChange={(picked) => {
              setOpen(false);
              onChange(picked);
            }}
            onDismiss={() => setOpen(false)}
          />
        </Suspense>
      ) : null}
    </>
  );
}
