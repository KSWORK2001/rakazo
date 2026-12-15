import { DatePicker, Host } from "@expo/ui/swift-ui";
import { accessibilityLabel, datePickerStyle, labelsHidden } from "@expo/ui/swift-ui/modifiers";
import { dateOfTime, timeOfDate } from "../../lib/native/calendar-day";
import { useResolvedAppearance } from "../../lib/native/native";
import { SettingsRow } from "./settings-group";
import type { SettingsTimeRowProps } from "./settings-time-row-props";

export function settingsTimeRowAvailable(): boolean {
  return true;
}

export function SettingsTimeRow({ title, time, onChange }: SettingsTimeRowProps) {
  const scheme = useResolvedAppearance();
  return (
    <SettingsRow
      title={title}
      trailing={
        <Host colorScheme={scheme} ignoreSafeArea="container" matchContents>
          <DatePicker
            title={title}
            selection={dateOfTime(time)}
            displayedComponents={["hourAndMinute"]}
            onDateChange={(date) => onChange(timeOfDate(date))}
            modifiers={[datePickerStyle("compact"), labelsHidden(), accessibilityLabel(title)]}
          />
        </Host>
      }
    />
  );
}
