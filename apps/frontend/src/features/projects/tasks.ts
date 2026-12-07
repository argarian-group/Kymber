import { type Priority } from "@/features/dashboard/priorities";
import { palette } from "@/lib/palette";
import { language, t } from "@/lib/i18n";

export type TaskPerson = { id: string; username: string };

export type Task = {
  id: string;
  number: number;
  key: string;
  project_id: string;
  list_id: string;
  position: number;
  title: string;
  has_description: boolean;
  priority: Priority;
  start_date: string | null;
  due_date: string | null;
  assignees: TaskPerson[];
  label_ids: string[];
  checklist_done: number;
  checklist_total: number;
  comment_count: number;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
};

export type TaskListColumn = { id: string; name: string; is_done: boolean; position: number };

export type TaskLabel = { id: string; name: string; color: LabelColor };

export type Board = { lists: TaskListColumn[]; labels: TaskLabel[]; tasks: Task[] };

export type ChecklistItem = { id: string; title: string; done: boolean };

export type Checklist = { id: string; title: string; items: ChecklistItem[] };

export type TaskComment = { id: string; author: TaskPerson | null; body: string; created_at: string; updated_at: string };

export type TaskActivity = { id: string; actor: TaskPerson | null; kind: string; payload: Record<string, unknown>; created_at: string };

export type TaskAttachment = { id: string; name: string; size: number; created_at: string };

export type TaskDetail = Task & { description: string; checklists: Checklist[]; attachments: TaskAttachment[]; comments: TaskComment[]; activity: TaskActivity[]; time_entries: { id: string; user: TaskPerson; started_at: string; ended_at: string | null }[]; deployed_at: string | null };

export type TaskFilters = { search: string; assignee: string; label: string; priority: string; due: string };

export const descriptionLimit = 20000;

export const commentLimit = 5000;

export const labelColors = palette;

export type LabelColor = keyof typeof palette;

export function boardPath(workspaceId: string, projectId: string) {
  return `/workspaces/${workspaceId}/projects/${projectId}`;
}

export function tasksInList(tasks: Task[], listId: string) {
  return tasks.filter(({ list_id }) => list_id === listId).sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
}

export function moveInBoard(board: Board, taskId: string, listId: string, position: number): Board {
  const moved = board.tasks.find(({ id }) => id === taskId);
  if (!moved) return board;
  const others = tasksInList(board.tasks, listId).filter(({ id }) => id !== taskId);
  const ordered = [...others.slice(0, position), moved, ...others.slice(position)];
  const updated = new Map(ordered.map((task, index) => [task.id, { ...task, list_id: listId, position: index + 1 }]));
  return { ...board, tasks: board.tasks.map((task) => updated.get(task.id) ?? task) };
}

export function positionBefore(board: Board, taskId: string, listId: string, beforeId: string | null) {
  const others = tasksInList(board.tasks, listId).filter(({ id }) => id !== taskId);
  const index = others.findIndex(({ id }) => id === beforeId);
  return index === -1 ? others.length : index;
}

export function dueDay(task: Pick<Task, "due_date">) {
  if (!task.due_date) return null;
  const [year, month, day] = task.due_date.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function daysUntil(day: Date) {
  const now = new Date();
  return Math.round((Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
}

export function isLate(task: Pick<Task, "due_date">, done: boolean) {
  const day = dueDay(task);
  return day !== null && !done && daysUntil(day) < 0;
}

export function dueLabel(task: Pick<Task, "due_date">, done: boolean) {
  const day = dueDay(task);
  if (!day) return "";
  const days = daysUntil(day);
  if (!done) {
    if (days === 0) return t("Today");
    if (days === 1) return t("Tomorrow");
    if (days === -1) return t("1 day late");
    if (days < 0) return t("{count} days late", { count: -days });
    if (days < 7) return t("In {count} days", { count: days });
  }
  return new Intl.DateTimeFormat(language, { month: "short", day: "numeric" }).format(day);
}

export function matchesFilters(task: Task, filters: TaskFilters, done: boolean) {
  const search = filters.search.trim().toLocaleLowerCase();
  if (search && !task.title.toLocaleLowerCase().includes(search) && task.key.toLocaleLowerCase() !== search) return false;
  if (filters.assignee === "none" && task.assignees.length > 0) return false;
  if (filters.assignee && filters.assignee !== "none" && !task.assignees.some(({ id }) => id === filters.assignee)) return false;
  if (filters.label && !task.label_ids.includes(filters.label)) return false;
  if (filters.priority && task.priority !== filters.priority) return false;
  const day = dueDay(task);
  if (filters.due === "none") return day === null;
  if (filters.due === "late") return isLate(task, done);
  if (filters.due === "week") return day !== null && !done && daysUntil(day) >= 0 && daysUntil(day) < 7;
  return true;
}
