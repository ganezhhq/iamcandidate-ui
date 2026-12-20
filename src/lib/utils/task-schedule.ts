import type { TaskSchedule } from "@/lib/types"

export function scheduleDateKey(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date)
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value
  return `${part("year")}-${part("month")}-${part("day")}`
}

export function dateInScheduleZone(date: string, timeZone: string): string {
  const day = new Date(`${date}T12:00:00Z`)
  const offset = new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "longOffset" })
    .formatToParts(day)
    .find((part) => part.type === "timeZoneName")?.value.replace("GMT", "") || "+00:00"
  return new Date(`${day.toISOString().slice(0, 10)}T12:00:00${offset}`).toISOString()
}

/** First matching calendar day, or the next occurrence after the current one. */
export function scheduledDueDate(schedule: TaskSchedule, dueDate: string, resolvedAt?: string): string {
  const due = new Date(`${scheduleDateKey(new Date(dueDate), schedule.timeZone)}T12:00:00Z`)
  const day = new Date(due)
  const weekdays = schedule.kind === "custom" ? schedule.weekdays
    : schedule.kind === "weekly" ? [due.getUTCDay()] : [0, 1, 2, 3, 4, 5, 6]
  if (resolvedAt) {
    day.setUTCDate(day.getUTCDate() + 1)
    const today = new Date(`${scheduleDateKey(new Date(resolvedAt), schedule.timeZone)}T12:00:00Z`)
    if (today > day) day.setTime(today.getTime())
  }
  while (!weekdays.includes(day.getUTCDay())) day.setUTCDate(day.getUTCDate() + 1)
  return dateInScheduleZone(day.toISOString().slice(0, 10), schedule.timeZone)
}
