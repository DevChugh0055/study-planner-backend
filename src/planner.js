// Planning logic. Pure functions with no database, so they are easy to test.

const MAX_BLOCK = 2;   // longest single session (hours)
const MAX_DAYS = 180;  // how far ahead we plan

function addDays(date, n) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// 0 = Monday ... 6 = Sunday
function weekday(date) {
  return (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7;
}

/**
 * Earliest deadline first: for each free day, give the time to the task
 * that is due soonest. Work is planned only before the due date.
 *
 * tasks:     [{ id, due_date, remaining }]
 * freeHours: 7 numbers, Monday to Sunday
 * usedToday: hours of today already marked done or missed
 */
function makePlan(tasks, freeHours, today, usedToday = 0) {
  const queue = tasks
    .filter((t) => t.remaining > 0)
    .map((t) => ({ ...t }))
    .sort((a, b) => a.due_date.localeCompare(b.due_date) || a.id - b.id);

  const sessions = [];

  for (let i = 0; i < MAX_DAYS; i++) {
    const date = addDays(today, i);
    let free = freeHours[weekday(date)] - (i === 0 ? usedToday : 0);

    for (const task of queue) {
      if (free <= 0) break;
      if (task.due_date <= date || task.remaining <= 0) continue;

      // one block per task per day, so different subjects get mixed
      const hours = Math.min(MAX_BLOCK, free, task.remaining);
      sessions.push({ task_id: task.id, date, hours });
      task.remaining -= hours;
      free -= hours;
    }

    // time still left: allow a second block of the most urgent tasks
    for (const task of queue) {
      if (free <= 0) break;
      if (task.due_date <= date || task.remaining <= 0) continue;

      const hours = Math.min(free, task.remaining);
      const existing = sessions.find((s) => s.task_id === task.id && s.date === date);
      if (existing) existing.hours += hours;
      else sessions.push({ task_id: task.id, date, hours });
      task.remaining -= hours;
      free -= hours;
    }
  }

  const unscheduled = queue
    .filter((t) => t.remaining > 0)
    .map((t) => ({ task_id: t.id, hours: t.remaining }));

  return { sessions, unscheduled };
}

module.exports = { makePlan, addDays, weekday };
