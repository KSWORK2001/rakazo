export type SettingsTimeRowProps = {
  title: string;
  /** Local `HH:MM`. */
  time: string;
  onChange: (time: string) => void;
};
