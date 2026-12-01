const test = require('node:test');
const assert = require('node:assert/strict');
const { safeCalendarModel, calendarMinutes, calendarDisplayTime, calendarDisplayRange, calendarHourLabel, calendarLayout } = require('../app');

test('Calendar accepts only bounded display fields and keeps provider identifiers out of the HUD model', () => {
  const model = safeCalendarModel({ date: '2026-12-01', timeZone: 'America/Chicago', events: [{ number: 1, summary: 'Planning', start: '2026-12-01T16:00:00Z', end: '2026-12-01T17:00:00Z', allDay: false, id: 'provider-id' }], tasks: [{ title: 'Review', due: '' }] });
  assert.deepEqual(model.events[0], { number: 1, summary: 'Planning', start: '2026-12-01T16:00:00Z', end: '2026-12-01T17:00:00Z', allDay: false });
  assert.equal(model.events[0].id, undefined);
  assert.equal(safeCalendarModel({ date: 'bad', timeZone: 'UTC' }), null);
});

test('Calendar uses the requested timezone and lays overlapping events into distinct columns', () => {
  const model = safeCalendarModel({ date: '2026-12-01', timeZone: 'America/Chicago', events: [
    { number: 1, summary: 'One', start: '2026-12-01T16:00:00Z', end: '2026-12-01T17:30:00Z', allDay: false },
    { number: 2, summary: 'Two', start: '2026-12-01T16:30:00Z', end: '2026-12-01T17:00:00Z', allDay: false },
    { number: 3, summary: 'Offsite', start: '2026-12-01', end: '2026-12-02', allDay: true },
  ], tasks: [] });
  assert.equal(calendarMinutes(model.events[0].start, model.date, model.timeZone), 600);
  const layout = calendarLayout(model);
  assert.equal(layout.allDay.length, 1);
  assert.equal(layout.timed.length, 2);
  assert.notEqual(layout.timed[0].column, layout.timed[1].column);
});

test('Calendar time display uses a 12-hour clock without changing timezone-aware layout calculations', () => {
  assert.equal(calendarHourLabel(0), '12 AM');
  assert.equal(calendarHourLabel(11), '11 AM');
  assert.equal(calendarHourLabel(12), '12 PM');
  assert.equal(calendarHourLabel(23), '11 PM');
  assert.equal(calendarDisplayTime('2026-12-01T20:30:00Z', 'America/Chicago'), '2:30 PM');
  assert.equal(calendarDisplayRange('2026-12-01T20:30:00Z', '2026-12-01T21:30:00Z', 'America/Chicago'), '2:30 PM – 3:30 PM');
  // The U.S. Central daylight-saving transition remains correct because Intl
  // formats the immutable ISO instant in the supplied calendar timezone.
  assert.equal(calendarDisplayTime('2026-06-01T17:30:00Z', 'America/Chicago'), '12:30 PM');
  assert.equal(calendarDisplayTime('2026-12-01T06:00:00Z', 'America/Chicago'), '12:00 AM');
});
