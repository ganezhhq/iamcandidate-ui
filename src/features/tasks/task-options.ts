import type { Task, TaskCategory } from "@/lib/types"

export const TASK_CATEGORIES: { value: TaskCategory; label: string }[] = [
  { value: "general", label: "General" },
  { value: "job_search", label: "Job search" },
  { value: "learning", label: "Learning" },
]

export const TASK_SCHEDULES = [
  { value: "once", label: "One-time" },
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "custom", label: "Custom weekdays" },
]

export const WEEKDAYS = [
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
  { value: 0, label: "Sun" },
]

export function taskScheduleLabel(schedule: NonNullable<Task["schedule"]>): string {
  if (schedule.kind === "custom") {
    return WEEKDAYS.filter((day) => schedule.weekdays.includes(day.value)).map((day) => day.label).join(", ")
  }
  return schedule.kind === "daily" ? "Daily" : "Weekly"
}

export function isTaskPending(task: Task): boolean {
  return task.status === "todo" || task.status === "in_progress"
}
