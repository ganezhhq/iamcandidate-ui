import type {
  Board,
  BookmarkInput,
  CertificationInput,
  ID,
  NoteInput,
  ProjectInput,
  SkillInput,
  Task,
  TaskInput,
  TaskPatch,
} from "@/lib/types"
import { delay, networkDelay } from "@/lib/utils/delay"
import { createId } from "@/lib/utils/id"
import { scheduledDueDate } from "@/lib/utils/task-schedule"

import type { BoardService, TaskService } from "../contracts"
import { MockCrudService } from "./crud"
import { collection, logActivity, NotFoundError, read, write } from "./db"

const tasks = collection("tasks")

function validateTask(task: Task) {
  if (task.schedule && !task.dueDate) throw new Error("Choose a start date for the schedule")
  if (task.status === "skipped" && !task.skipReason?.trim()) throw new Error("Enter a reason for skipping")
  if (task.status === "done" && task.checklist?.some((item) => !item.checked)) {
    throw new Error("Check off all checklist items before completing the task")
  }
}

export class MockProjectService extends MockCrudService<"projects", ProjectInput> {
  constructor() {
    super({
      key: "projects",
      idPrefix: "prj",
      build: (input, id, now) => ({ ...input, id, updatedAt: now }),
      touch: (_item, now) => ({ updatedAt: now }),
      onCreate: (project) => ({
        type: "project_updated",
        title: `Project created: ${project.name}`,
        entity: { type: "project", id: project.id },
      }),
    })
  }
}

export class MockNoteService extends MockCrudService<"notes", NoteInput> {
  constructor() {
    super({
      key: "notes",
      idPrefix: "note",
      build: (input, id, now) => ({ ...input, id, createdAt: now, updatedAt: now }),
      touch: (_item, now) => ({ updatedAt: now }),
      onCreate: (note) => ({
        type: "note_created",
        title: "Note created",
        description: note.title,
        entity: { type: "note", id: note.id },
      }),
    })
  }
}

export class MockBoardService implements BoardService {
  async get(): Promise<Board> {
    await delay(200)
    return read("board")
  }

  async save(content: string): Promise<Board> {
    await networkDelay()
    const board = { content, updatedAt: new Date().toISOString() }
    write("board", board)
    return board
  }
}

export class MockSkillService extends MockCrudService<"skills", SkillInput> {
  constructor() {
    super({ key: "skills", idPrefix: "sk", build: (input, id) => ({ ...input, id }) })
  }
}

export class MockCertificationService extends MockCrudService<"certifications", CertificationInput> {
  constructor() {
    super({ key: "certifications", idPrefix: "cert", build: (input, id) => ({ ...input, id }) })
  }
}

export class MockBookmarkService extends MockCrudService<"bookmarks", BookmarkInput> {
  constructor() {
    super({
      key: "bookmarks",
      idPrefix: "bm",
      build: (input, id, now) => ({ ...input, id, createdAt: now }),
    })
  }
}

export class MockTaskService implements TaskService {
  async getTasks(): Promise<Task[]> {
    await delay(300)
    return tasks.all()
  }

  async createTask(input: TaskInput): Promise<Task> {
    await networkDelay()
    const task: Task = {
      ...input,
      id: createId("tsk"),
      createdAt: new Date().toISOString(),
      completedAt: input.status === "done" ? new Date().toISOString() : undefined,
      skippedAt: input.status === "skipped" ? new Date().toISOString() : undefined,
      skipReason: input.status === "skipped" ? input.skipReason?.trim() : undefined,
    }
    if (task.schedule && (task.status === "done" || task.status === "skipped")) {
      throw new Error("Create recurring tasks as pending")
    }
    validateTask(task)
    if (task.schedule && task.dueDate) task.dueDate = scheduledDueDate(task.schedule, task.dueDate)
    tasks.insert(task)
    logActivity({
      type: "task_created",
      title: "Task created",
      description: task.title,
      entity: { type: "task", id: task.id },
    })
    return task
  }

  async updateTask(id: ID, { expectedDueDate, ...patch }: TaskPatch): Promise<Task> {
    await networkDelay()
    return this.saveTask(id, patch, expectedDueDate)
  }

  private saveTask(id: ID, patch: Partial<TaskInput>, expectedDueDate?: string): Task {
    const all = tasks.all()
    const existing = all.find((task) => task.id === id)
    if (!existing) throw new NotFoundError("Task", id)
    if (existing.seriesId) throw new Error("Recurring task history is read-only")
    if (expectedDueDate && expectedDueDate !== existing.dueDate) {
      throw new Error("This task has moved to its next occurrence. Refresh and try again.")
    }
    const now = new Date().toISOString()
    const next = { ...existing, ...patch }
    next.completedAt = next.status === "done" ? existing.completedAt ?? now : undefined
    next.skippedAt = next.status === "skipped" ? existing.skippedAt ?? now : undefined
    next.skipReason = next.status === "skipped" ? next.skipReason?.trim() : undefined
    validateTask(next)
    if (next.schedule && next.dueDate && (patch.schedule || patch.dueDate)) {
      next.dueDate = scheduledDueDate(next.schedule, next.dueDate)
    }
    const completed = next.status === "done" && existing.status !== "done"
    let history: Task | undefined
    if (next.schedule && next.dueDate && (next.status === "done" || next.status === "skipped")) {
      if (next.status === existing.status || !existing.schedule || !expectedDueDate || next.dueDate !== existing.dueDate) {
        throw new Error("Resolve the current occurrence from the task checklist")
      }
      history = { ...next, id: createId("occ"), seriesId: next.id }
      next.status = "todo"
      next.dueDate = scheduledDueDate(next.schedule, next.dueDate, now)
      next.createdAt = now
      next.checklist = next.checklist?.map((item) => ({ ...item, checked: false }))
      next.completedAt = next.skippedAt = next.skipReason = undefined
    }
    const updated = all.map((task) => task.id === id ? next : task)
    tasks.replaceAll(history ? [history, ...updated] : updated)
    if (completed) {
      logActivity({
        type: "task_completed",
        title: "Task completed",
        description: next.title,
        entity: { type: "task", id: history?.id ?? id },
      })
    }
    return next
  }

  async toggleComplete(id: ID): Promise<Task> {
    await delay(250)
    const existing = tasks.find(id)
    if (!existing) throw new NotFoundError("Task", id)
    if (existing.schedule) throw new Error("Resolve the current occurrence from the task checklist")
    return this.saveTask(id, { status: existing.status === "done" || existing.status === "skipped" ? "todo" : "done" })
  }

  async deleteTask(id: ID): Promise<void> {
    await networkDelay()
    if (tasks.find(id)?.seriesId) throw new Error("Recurring task history is read-only")
    tasks.remove(id)
  }
}
