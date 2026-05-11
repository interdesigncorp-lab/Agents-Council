import type { CouncilTask } from "../shared/types.js";

export function normalizeTasks(tasks: CouncilTask[]): CouncilTask[] {
  let inProgressSeen = false;
  const orderedTasks: CouncilTask[] = tasks
    .map((task, index) => ({
      ...task,
      order: typeof task.order === "number" && Number.isFinite(task.order) ? task.order : index
    }))
    .map((task) => {
      if (task.status !== "in_progress") return task;
      if (!inProgressSeen) {
        inProgressSeen = true;
        return task;
      }
      return { ...task, status: "waiting" as const };
    });

  return orderedTasks.sort(compareTasks);
}

function compareTasks(left: CouncilTask, right: CouncilTask): number {
  return (left.order ?? 0) - (right.order ?? 0) || left.updatedAt.localeCompare(right.updatedAt);
}
