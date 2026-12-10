const test = require('node:test');
const assert = require('node:assert');
const { makePlan, weekday } = require('../src/planner');

const TODAY = '2026-12-14'; // a Monday
const free = [2, 2, 2, 2, 2, 0, 0];
const total = (list) => list.reduce((sum, s) => sum + s.hours, 0);

test('Monday is day 0', () => assert.equal(weekday(TODAY), 0));

test('plans all hours before the due date', () => {
  const { sessions, unscheduled } = makePlan([{ id: 1, due_date: '2026-12-18', remaining: 6 }], free, TODAY);
  assert.equal(total(sessions), 6);
  assert.ok(sessions.every((s) => s.date < '2026-12-18'));
  assert.equal(unscheduled.length, 0);
});

test('earliest deadline goes first', () => {
  const { sessions } = makePlan(
    [{ id: 1, due_date: '2026-12-25', remaining: 4 }, { id: 2, due_date: '2026-12-17', remaining: 4 }],
    free, TODAY
  );
  assert.equal(sessions[0].task_id, 2);
});

test('never goes over the free hours of a day', () => {
  const { sessions } = makePlan(
    [{ id: 1, due_date: '2026-12-30', remaining: 9 }, { id: 2, due_date: '2026-12-30', remaining: 9 }],
    free, TODAY
  );
  for (const date of new Set(sessions.map((s) => s.date))) {
    assert.ok(total(sessions.filter((s) => s.date === date)) <= free[weekday(date)]);
  }
});

test('reports hours that do not fit', () => {
  const { unscheduled } = makePlan([{ id: 1, due_date: '2026-12-16', remaining: 10 }], free, TODAY);
  assert.deepEqual(unscheduled, [{ task_id: 1, hours: 6 }]);
});

test('time already used today is not planned twice', () => {
  const { sessions } = makePlan([{ id: 1, due_date: '2026-12-18', remaining: 2 }], free, TODAY, 2);
  assert.equal(sessions[0].date, '2026-12-15');
});
