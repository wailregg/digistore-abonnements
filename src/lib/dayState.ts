import { useCallback, useState } from "react";
import { today } from "./dates";

const PREFIX = "ds-abonnements-day:";

/** What useDayState kept today, read from another screen. */
export function readDay<T>(name: string, initial: T): T {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFIX + name) ?? "null") as { day: string; value: T } | null;
    return saved?.day === today() ? saved.value : initial;
  } catch {
    return initial;
  }
}

/** State that survives closing the app until midnight (who already got a message, a list half done…). Only ids go in it. */
export function useDayState<T>(name: string, initial: T): [T, (v: T | ((old: T) => T)) => void] {
  const key = PREFIX + name;
  const [value, setValue] = useState<T>(() => readDay(name, initial));
  const set = useCallback(
    (v: T | ((old: T) => T)) =>
      setValue((old) => {
        const next = typeof v === "function" ? (v as (old: T) => T)(old) : v;
        try {
          localStorage.setItem(key, JSON.stringify({ day: today(), value: next }));
        } catch {
          /* only lost on reload */
        }
        return next;
      }),
    [key],
  );
  return [value, set];
}
