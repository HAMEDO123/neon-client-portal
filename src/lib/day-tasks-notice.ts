// The 11:00 notice: how many tasks each person has today (2026-12-17: «بدنا
// نسوي اشعار يومي لكل موظف بعدد التاسكات الي عليه عالساعه 11، وبس يكبس
// عالاشعار يوديه عتاسكات اليوم جوا التطبيق»).
//
// Pure, so the wording, the hour and the link are tested. The store side is
// lib/notifications/day-tasks-events.ts.

/** The hour (studio time) it goes out. The scheduler passes every ten minutes, so it lands 11:00–11:10. */
export const DAY_TASKS_HOUR = 11;

/** Where tapping it goes: the task list on Open (the owner, 2026-12-17: «عليه فلتر open tasks»), today first. The phone app opens its Tasks tab for any /employee/tasks link. */
export const DAY_TASKS_URL = "/employee/tasks?filter=open";

/** Arabic counting: مهمة وحدة، مهمتين، 3–10 مهام، 11 فما فوق مهمة. */
export function tasksWord(count: number) {
  if (count === 1) return "مهمة وحدة";
  if (count === 2) return "مهمتين";
  if (count >= 3 && count <= 10) return `${count} مهام`;
  return `${count} مهمة`;
}

export function dayTasksCopy(count: number) {
  return { title: `مهامك اليوم: ${tasksWord(count)}`, message: `عندك ${tasksWord(count)} لليوم. اضغط لتشوفها.` };
}

/** Once per person per day, whatever the number. */
export function dayTasksKey(employeeId: string, dayKey: string) {
  return `DAY_TASKS:${employeeId}:${dayKey}`;
}
