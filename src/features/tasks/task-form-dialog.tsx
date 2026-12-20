"use client"

import { PlusIcon, Trash2Icon } from "lucide-react"
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form"
import { z } from "zod"

import { Field, SimpleSelect } from "@/components/shared/form"
import { FormDialog } from "@/components/shared/form-dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { TASK_PRIORITIES, TASK_STATUSES } from "@/lib/constants"
import { useApplications, useById, useCompanies, useProjects } from "@/lib/store/queries"
import type { RelatedItem, Task, TaskSchedule } from "@/lib/types"
import { fromDateInput, toDateInput } from "@/lib/utils/dates"
import { dateInScheduleZone, scheduleDateKey } from "@/lib/utils/task-schedule"
import { zodResolver } from "@/lib/utils/zod-resolver"

import { useCreateTask, useUpdateTask } from "./hooks"
import { TASK_CATEGORIES, TASK_SCHEDULES, WEEKDAYS } from "./task-options"

const NONE = "__none"

const schema = z.object({
  title: z.string().trim().min(2, "Give the task a title"),
  description: z.string(),
  priority: z.enum(["low", "medium", "high", "critical"]),
  status: z.enum(["todo", "in_progress", "done", "skipped"]),
  category: z.enum(["general", "job_search", "learning"]),
  frequency: z.enum(["once", "daily", "weekly", "custom"]),
  weekdays: z.array(z.number()),
  checklist: z.array(z.object({
    label: z.string().trim().min(1, "Enter a checklist item").max(200),
    checked: z.boolean(),
  })).max(20),
  dueDate: z.string(),
  related: z.string(),
}).superRefine((values, ctx) => {
  if (values.frequency !== "once" && !values.dueDate) {
    ctx.addIssue({ code: "custom", path: ["dueDate"], message: "Choose a start date" })
  }
  if (values.frequency === "custom" && !values.weekdays.length) {
    ctx.addIssue({ code: "custom", path: ["weekdays"], message: "Choose at least one weekday" })
  }
})

type FormValues = z.infer<typeof schema>

export function TaskFormDialog({
  open,
  onOpenChange,
  task,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  task?: Task
}) {
  const { data: applications = [] } = useApplications()
  const { data: projects = [] } = useProjects()
  const { data: companies } = useCompanies()
  const companyById = useById(companies)
  const create = useCreateTask()
  const update = useUpdateTask()
  const timeZone = task?.schedule?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone

  const relatedOptions: Array<{ value: string; label: string; item: RelatedItem }> = [
    ...applications.map((a) => {
      const label = `${companyById.get(a.companyId)?.name ?? "Company"} — ${a.role}`
      return { value: `application:${a.id}`, label, item: { type: "application" as const, id: a.id, label } }
    }),
    ...projects.map((p) => ({
      value: `project:${p.id}`,
      label: `Project · ${p.name}`,
      item: { type: "project" as const, id: p.id, label: p.name },
    })),
  ]
  if (task?.related && !relatedOptions.some((o) => o.value === `${task.related?.type}:${task.related?.id}`)) {
    relatedOptions.push({
      value: `${task.related.type}:${task.related.id}`,
      label: task.related.label,
      item: task.related,
    })
  }

  const { register, control, handleSubmit, formState } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: task?.title ?? "",
      description: task?.description ?? "",
      priority: task?.priority ?? "medium",
      status: task?.status ?? "todo",
      category: task?.category ?? "general",
      frequency: task?.schedule?.kind ?? "once",
      weekdays: task?.schedule?.kind === "custom" ? task.schedule.weekdays : [],
      checklist: task?.checklist ?? [],
      dueDate: task?.schedule && task.dueDate
        ? scheduleDateKey(new Date(task.dueDate), timeZone)
        : toDateInput(task ? task.dueDate : new Date().toISOString()),
      related: task?.related ? `${task.related.type}:${task.related.id}` : NONE,
    },
  })
  const frequency = useWatch({ control, name: "frequency" })
  const category = useWatch({ control, name: "category" })
  const { fields, append, remove } = useFieldArray({ control, name: "checklist" })
  const statusOptions = TASK_STATUSES.filter((option) =>
    option.value === "skipped" ? task?.status === "skipped"
      : option.value !== "done" || frequency === "once")

  const onSubmit = handleSubmit(async (values) => {
    const schedule: TaskSchedule | undefined = values.frequency === "once" ? undefined
      : values.frequency === "custom" ? { kind: "custom", timeZone, weekdays: values.weekdays }
        : { kind: values.frequency, timeZone }
    const input = {
      title: values.title,
      description: values.description,
      priority: values.priority,
      status: schedule ? (values.status === "in_progress" ? "in_progress" as const : "todo" as const) : values.status,
      category: values.category,
      schedule,
      checklist: values.checklist,
      dueDate: schedule ? dateInScheduleZone(values.dueDate, timeZone) : fromDateInput(values.dueDate),
      related: relatedOptions.find((o) => o.value === values.related)?.item,
    }
    const result = task
      ? await update.mutate(task.id, { ...input, expectedDueDate: task.schedule ? task.dueDate : undefined })
      : await create.mutate(input)
    if (result) onOpenChange(false)
  })

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={task ? "Edit task" : "New task"}
      submitLabel={task ? "Save changes" : "Create task"}
      pending={create.isPending || update.isPending}
      onSubmit={onSubmit}
    >
      <Field label="Title" htmlFor="t-title" error={formState.errors.title?.message}>
        <Input id="t-title" placeholder={category === "learning" ? "Practice system design" : category === "job_search" ? "Apply for jobs on Naukri" : "Follow up with recruiter"} aria-invalid={!!formState.errors.title} {...register("title")} />
      </Field>
      <Field label="Description" htmlFor="t-desc">
        <Textarea id="t-desc" rows={3} {...register("description")} />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="Priority">
          <Controller
            control={control}
            name="priority"
            render={({ field }) => (
              <SimpleSelect value={field.value} onValueChange={field.onChange} options={TASK_PRIORITIES} />
            )}
          />
        </Field>
        <Field label="Status">
          <Controller
            control={control}
            name="status"
            render={({ field }) => (
              <SimpleSelect value={statusOptions.some((option) => option.value === field.value) ? field.value : "todo"} onValueChange={field.onChange} options={statusOptions} />
            )}
          />
        </Field>
        <Field label={frequency === "once" ? "Due date" : task?.schedule ? "Current due date" : "Start date"} htmlFor="t-due" error={formState.errors.dueDate?.message}>
          <Input id="t-due" type="date" {...register("dueDate")} />
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Category">
          <Controller control={control} name="category" render={({ field }) => (
            <SimpleSelect value={field.value} onValueChange={field.onChange} options={TASK_CATEGORIES} />
          )} />
        </Field>
        <Field label="Schedule">
          <Controller control={control} name="frequency" render={({ field }) => (
            <SimpleSelect value={field.value} onValueChange={field.onChange} options={TASK_SCHEDULES} />
          )} />
        </Field>
      </div>
      {frequency === "custom" && (
        <Field label="Repeat on" error={formState.errors.weekdays?.message}>
          <Controller control={control} name="weekdays" render={({ field }) => (
            <div className="flex flex-wrap gap-2">
              {WEEKDAYS.map((day) => (
                <label key={day.value} className="flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-sm">
                  <Checkbox aria-label={day.label} checked={field.value.includes(day.value)} onCheckedChange={(checked) =>
                    field.onChange(checked ? [...field.value, day.value] : field.value.filter((value) => value !== day.value))
                  } />
                  {day.label}
                </label>
              ))}
            </div>
          )} />
        </Field>
      )}
      <Field label="Checklist">
        <div className="space-y-2">
          {fields.map((item, index) => (
            <div key={item.id} className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <Input aria-label={`Checklist item ${index + 1}`} placeholder="Add a step" maxLength={200} {...register(`checklist.${index}.label`)} />
                {formState.errors.checklist?.[index]?.label?.message && (
                  <p className="mt-1 text-xs text-destructive">{formState.errors.checklist[index]?.label?.message}</p>
                )}
              </div>
              <Button type="button" variant="ghost" size="icon" aria-label={`Remove checklist item ${index + 1}`} onClick={() => remove(index)}>
                <Trash2Icon />
              </Button>
            </div>
          ))}
          <Button type="button" variant="outline" size="sm" disabled={fields.length >= 20} onClick={() => append({ label: "", checked: false })}>
            <PlusIcon /> Add checklist item
          </Button>
        </div>
      </Field>
      <Field label="Related to">
        <Controller
          control={control}
          name="related"
          render={({ field }) => (
            <SimpleSelect
              value={field.value}
              onValueChange={field.onChange}
              options={[{ value: NONE, label: "Nothing" }, ...relatedOptions]}
            />
          )}
        />
      </Field>
    </FormDialog>
  )
}
