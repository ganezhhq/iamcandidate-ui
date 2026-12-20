"use client"

import { useRef } from "react"
import { toast } from "sonner"

import { applicationService, companyService } from "@/lib/services"
import { QK } from "@/lib/store/queries"
import { removeItem, setQueryData, upsertItem, useMutation } from "@/lib/store/query"
import type { Application, ApplicationInput, ApplicationStatus, CompanyInput, ID, TimelineEvent } from "@/lib/types"
import { applicationStatus } from "@/lib/constants"

export function useCreateApplication() {
  return useMutation(
    async (input: ApplicationInput, newCompany?: CompanyInput) => {
      let companyId = input.companyId
      if (newCompany) {
        const company = await companyService.createCompany(newCompany)
        upsertItem(QK.companies, company)
        companyId = company.id
      }
      return applicationService.createApplication({ ...input, companyId })
    },
    {
      onSuccess: (app) => upsertItem(QK.applications, app),
      success: (app) => `Application added — ${app.role}`,
      error: "Couldn't create application",
    },
  )
}

export function useUpdateApplication() {
  return useMutation(
    (id: ID, patch: Partial<ApplicationInput>) => applicationService.updateApplication(id, patch),
    {
      onSuccess: (app) => upsertItem(QK.applications, app),
      success: "Application updated",
      error: "Couldn't update application",
    },
  )
}

/** Optimistic status change — the Kanban card moves immediately. */
export function useChangeApplicationStatus() {
  const previous = useRef<Application[] | undefined>(undefined)
  return useMutation(
    (id: ID, status: ApplicationStatus) => applicationService.changeStatus(id, status),
    {
      onMutate: (id, status) => {
        setQueryData<Application[]>(QK.applications, (list) => {
          previous.current = list
          return list.map((app) => (app.id === id ? { ...app, status } : app))
        })
      },
      onSuccess: (app) => upsertItem(QK.applications, app),
      onError: () => {
        const snapshot = previous.current
        if (snapshot) {
          setQueryData<Application[]>(QK.applications, () => snapshot)
        }
      },
      success: (app) => `Moved to ${applicationStatus(app.status).label}`,
      error: "Couldn't change status",
    },
  )
}

export function useDeleteApplication() {
  return useMutation((id: ID) => applicationService.deleteApplication(id), {
    onSuccess: (_, id) => removeItem(QK.applications, id),
    success: "Application deleted",
    error: "Couldn't delete application",
  })
}

export function useDeleteApplications() {
  return useMutation(
    async (ids: readonly ID[]) => {
      const deleted: ID[] = []
      const failed: ID[] = []
      // Bound the number of concurrent requests when a whole view is selected.
      const batchSize = 5
      for (let start = 0; start < ids.length; start += batchSize) {
        const batch = ids.slice(start, start + batchSize)
        const results = await Promise.allSettled(batch.map((id) => applicationService.deleteApplication(id)))
        results.forEach((result, index) => {
          const target = result.status === "fulfilled" ? deleted : failed
          target.push(batch[index])
        })
      }
      return { deleted, failed }
    },
    {
      onSuccess: ({ deleted, failed }) => {
        const deletedIds = new Set(deleted)
        if (deletedIds.size) {
          setQueryData<Application[]>(QK.applications, (list) => list.filter((app) => !deletedIds.has(app.id)))
        }
        const message = `Deleted ${deleted.length} ${deleted.length === 1 ? "application" : "applications"}`
        if (failed.length) {
          const failure = `Couldn't delete ${failed.length} ${failed.length === 1 ? "application" : "applications"}`
          if (deleted.length) toast.warning(`${message}. ${failure}.`)
          else toast.error(failure)
        } else {
          toast.success(message)
        }
      },
      error: "Couldn't delete selected applications",
    },
  )
}

export function useAddTimelineEvent() {
  return useMutation(
    (id: ID, event: Omit<TimelineEvent, "id">) => applicationService.addTimelineEvent(id, event),
    {
      onSuccess: (app) => upsertItem(QK.applications, app),
      success: "Added to timeline",
    },
  )
}
