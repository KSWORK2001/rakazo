import { Host, TimePickerDialog } from "@expo/ui/jetpack-compose";
import { dateOfTime, timeOfDate } from "../../lib/native/calendar-day";

export default function ComposeTimeDialog({
  time,
  onChange,
  onDismiss,
}: {
  time: string;
  onChange: (time: string) => void;
  onDismiss: () => void;
}) {
  return (
    <Host>
      <TimePickerDialog
        initialDate={dateOfTime(time).toISOString()}
        onDateSelected={(date) => onChange(timeOfDate(date))}
        onDismissRequest={onDismiss}
      />
    </Host>
  );
}
