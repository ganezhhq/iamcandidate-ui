"use client"

import { Combobox } from "@base-ui/react/combobox"
import { useId } from "react"
import { Controller, useForm, useWatch } from "react-hook-form"
import { z } from "zod"

import { Field, SimpleSelect } from "@/components/shared/form"
import { FormDialog } from "@/components/shared/form-dialog"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { APPLICATION_STATUSES, PRIORITIES, WORK_MODES } from "@/lib/constants"
import { useCompanies, useContacts, useResumes } from "@/lib/store/queries"
import type { Application, ApplicationStatus } from "@/lib/types"
import { fromDateInput, toDateInput } from "@/lib/utils/dates"
import { zodResolver } from "@/lib/utils/zod-resolver"

import { useCreateApplication, useUpdateApplication } from "./hooks"

const NONE = "__none"

const schema = z
  .object({
    companyId: z.string(),
    newCompany: z.string().trim().max(200, "Company name must be 200 characters or fewer"),
    role: z.string().trim().min(2, "Role is required"),
    location: z.string().trim(),
    workMode: z.enum(["remote", "hybrid", "onsite"]),
    salary: z.string().trim(),
    status: z.enum(["wishlist", "applied", "recruiter", "technical", "hr", "offer", "rejected"]),
    priority: z.enum(["low", "medium", "high"]),
    appliedDate: z.string(),
    nextFollowUp: z.string(),
    jobUrl: z.union([z.literal(""), z.url("Enter a valid URL")]),
    jobId: z.string().trim(),
    source: z.string().trim(),
    recruiterId: z.string(),
    resumeId: z.string(),
    description: z.string(),
    notes: z.string(),
  })
  .refine(
    (v) => Boolean(v.companyId || v.newCompany),
    { message: "Choose a company or add a new one", path: ["companyId"] },
  )

type FormValues = z.infer<typeof schema>

function defaults(app?: Application, status?: ApplicationStatus): FormValues {
  return {
    companyId: app?.companyId ?? "",
    newCompany: "",
    role: app?.role ?? "",
    location: app?.location ?? "",
    workMode: app?.workMode ?? "hybrid",
    salary: app?.salary ?? "",
    status: app?.status ?? status ?? "applied",
    priority: app?.priority ?? "medium",
    appliedDate: toDateInput(app?.appliedDate ?? (app ? undefined : new Date().toISOString())),
    nextFollowUp: toDateInput(app?.nextFollowUp),
    jobUrl: app?.jobUrl ?? "",
    jobId: app?.jobId ?? "",
    source: app?.source ?? "",
    recruiterId: app?.recruiterId ?? NONE,
    resumeId: app?.resumeId ?? NONE,
    description: app?.description ?? "",
    notes: app?.notes ?? "",
  }
}

export function ApplicationFormDialog({
  open,
  onOpenChange,
  application,
  initialStatus,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  application?: Application
  initialStatus?: ApplicationStatus
}) {
  const { data: companies = [] } = useCompanies()
  const { data: contacts = [] } = useContacts()
  const { data: resumes = [] } = useResumes()
  const create = useCreateApplication()
  const update = useUpdateApplication()
  const pending = create.isPending || update.isPending

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: defaults(application, initialStatus),
  })
  const { register, control, handleSubmit, formState } = form
  const errors = formState.errors
  const companyInputId = useId()
  const companyId = useWatch({ control, name: "companyId" })
  const newCompany = useWatch({ control, name: "newCompany" })
  const companyOptions = companies.map((company) => ({ value: company.id, label: company.name }))
  const companyQuery = newCompany.trim().toLowerCase()
  const matchingCompanies = companyOptions.filter((option) => option.label.toLowerCase().includes(companyQuery))
  const matchingCompany = companyOptions.find((option) => option.label.trim().toLowerCase() === companyQuery)

  const onSubmit = handleSubmit(async (values) => {
    if (pending) return
    const existingCompanyId = values.companyId || companyOptions.find(
      (option) => option.label.trim().toLowerCase() === values.newCompany.toLowerCase(),
    )?.value
    const input = {
      companyId: existingCompanyId ?? "",
      role: values.role,
      location: values.location || "Remote",
      workMode: values.workMode,
      salary: values.salary || undefined,
      status: values.status,
      priority: values.priority,
      appliedDate: fromDateInput(values.appliedDate),
      nextFollowUp: fromDateInput(values.nextFollowUp),
      jobUrl: values.jobUrl || undefined,
      jobId: values.jobId || undefined,
      source: values.source || undefined,
      recruiterId: values.recruiterId === NONE ? undefined : values.recruiterId,
      resumeId: values.resumeId === NONE ? undefined : values.resumeId,
      description: values.description || undefined,
      notes: values.notes,
    }
    const result = application
      ? await update.mutate(application.id, input)
      : await create.mutate(
          input,
          !existingCompanyId
            ? {
                name: values.newCompany,
                industry: "—",
                website: "",
                location: values.location,
                size: "—",
                status: "active",
                description: "",
                notes: "",
              }
            : undefined,
        )
    if (result) onOpenChange(false)
  })

  const contactOptions = [
    { value: NONE, label: "None" },
    ...contacts.map((c) => ({ value: c.id, label: `${c.name} · ${c.role}` })),
  ]
  const resumeOptions = [
    { value: NONE, label: "None" },
    ...resumes.map((r) => ({ value: r.id, label: `${r.title} (${r.version})` })),
  ]

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={application ? "Edit application" : "New application"}
      description={application ? undefined : "Track a role you're interested in or have applied to."}
      submitLabel={application ? "Save changes" : "Create application"}
      pending={pending}
      onSubmit={onSubmit}
      size="lg"
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field
          label="Company"
          htmlFor={companyInputId}
          error={errors.companyId?.message ?? errors.newCompany?.message}
          hint={!application && companyQuery && !companyId && !matchingCompany
            ? "This company will be added when you create the application."
            : undefined}
        >
          {application ? (
            <Controller
              control={control}
              name="companyId"
              render={({ field }) => (
                <SimpleSelect
                  id={companyInputId}
                  value={field.value || undefined}
                  onValueChange={field.onChange}
                  options={companyOptions}
                  placeholder="Select company"
                  invalid={!!errors.companyId}
                />
              )}
            />
          ) : (
            <Combobox.Root
              items={companyOptions}
              filteredItems={matchingCompanies}
              value={companyOptions.find((option) => option.value === companyId) ?? matchingCompany ?? null}
              isItemEqualToValue={(option, value) => option.value === value.value}
              inputValue={newCompany}
              onInputValueChange={(value, { reason }) => {
                if (reason !== "input-change" && reason !== "input-clear") return
                form.setValue("companyId", "")
                form.setValue("newCompany", value, { shouldDirty: true, shouldValidate: formState.isSubmitted })
                if (value.trim()) form.clearErrors("companyId")
              }}
              onValueChange={(option) => {
                if (!option) return
                form.setValue("companyId", option.value, { shouldDirty: true })
                form.setValue("newCompany", option.label, { shouldDirty: true })
                form.clearErrors(["companyId", "newCompany"])
              }}
              disabled={pending}
            >
              <Combobox.Input
                render={<Input />}
                id={companyInputId}
                placeholder="Search or type a company name"
                maxLength={200}
                aria-invalid={!!(errors.companyId || errors.newCompany)}
              />
              <Combobox.Portal>
                <Combobox.Positioner sideOffset={4} className="z-50">
                  <Combobox.Popup className="w-(--anchor-width) rounded-lg border bg-popover text-popover-foreground shadow-md">
                    <Combobox.Empty className="px-3 py-2 text-sm text-muted-foreground empty:hidden">
                      No matching companies
                    </Combobox.Empty>
                    <Combobox.List className="max-h-48 overflow-y-auto p-1 empty:hidden">
                      {(option: (typeof companyOptions)[number]) => (
                        <Combobox.Item
                          key={option.value}
                          value={option}
                          className="cursor-default rounded-md px-2 py-1.5 text-sm outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                        >
                          {option.label}
                        </Combobox.Item>
                      )}
                    </Combobox.List>
                  </Combobox.Popup>
                </Combobox.Positioner>
              </Combobox.Portal>
            </Combobox.Root>
          )}
        </Field>
        <Field label="Role" htmlFor="role" error={errors.role?.message}>
          <Input id="role" placeholder="Frontend Engineer" aria-invalid={!!errors.role} {...register("role")} />
        </Field>
        <Field label="Status">
          <Controller
            control={control}
            name="status"
            render={({ field }) => (
              <SimpleSelect value={field.value} onValueChange={field.onChange} options={APPLICATION_STATUSES} />
            )}
          />
        </Field>
        <Field label="Priority">
          <Controller
            control={control}
            name="priority"
            render={({ field }) => (
              <SimpleSelect value={field.value} onValueChange={field.onChange} options={PRIORITIES} />
            )}
          />
        </Field>
        <Field label="Location" htmlFor="location">
          <Input id="location" placeholder="Bengaluru" {...register("location")} />
        </Field>
        <Field label="Work mode">
          <Controller
            control={control}
            name="workMode"
            render={({ field }) => (
              <SimpleSelect value={field.value} onValueChange={field.onChange} options={WORK_MODES} />
            )}
          />
        </Field>
        <Field label="Salary range" htmlFor="salary">
          <Input id="salary" placeholder="₹25–30 LPA" {...register("salary")} />
        </Field>
        <Field label="Source" htmlFor="source">
          <Input id="source" placeholder="LinkedIn, Referral…" {...register("source")} />
        </Field>
        <Field label="Applied date" htmlFor="appliedDate">
          <Input id="appliedDate" type="date" {...register("appliedDate")} />
        </Field>
        <Field label="Next follow-up" htmlFor="nextFollowUp">
          <Input id="nextFollowUp" type="date" {...register("nextFollowUp")} />
        </Field>
        <Field label="Job URL" htmlFor="jobUrl" error={errors.jobUrl?.message}>
          <Input id="jobUrl" placeholder="https://…" aria-invalid={!!errors.jobUrl} {...register("jobUrl")} />
        </Field>
        <Field label="Job ID" htmlFor="jobId">
          <Input id="jobId" placeholder="HM-48213" {...register("jobId")} />
        </Field>
        <Field label="Recruiter / contact">
          <Controller
            control={control}
            name="recruiterId"
            render={({ field }) => (
              <SimpleSelect value={field.value} onValueChange={field.onChange} options={contactOptions} />
            )}
          />
        </Field>
        <Field label="Resume used">
          <Controller
            control={control}
            name="resumeId"
            render={({ field }) => (
              <SimpleSelect value={field.value} onValueChange={field.onChange} options={resumeOptions} />
            )}
          />
        </Field>
      </div>
      <Field label="Job description" htmlFor="description">
        <Textarea id="description" rows={3} placeholder="Paste key responsibilities…" {...register("description")} />
      </Field>
      <Field label="Notes" htmlFor="notes">
        <Textarea id="notes" rows={2} placeholder="Anything to remember" {...register("notes")} />
      </Field>
    </FormDialog>
  )
}
