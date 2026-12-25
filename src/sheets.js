// The edit sheets that slide up from the bottom: feed, bottle, diaper, timed note, general note.
// Same rules as the Android dialogs.

import { icons } from './icons.js';
import { esc } from './views.js';
import {
  addDays, at, BOTH, dayKey, defaultTime, durationMs, edited, editedRunning, Fmt, hhmm, normalizeEnd, parseDayKey, sidesShort, uuid,
} from './logic.js';

const MIN = 60000;

/** Amounts offered as one-tap chips in the bottle sheet, in ml. */
export const BOTTLE_AMOUNTS = [20, 30, 40, 50, 60, 70, 80, 90, 100, 120, 150];

/**
 * A fresh sheet for adding (original = null) or editing an entry. A bottle is a feed, so its
 * sheet saves to 'feeds' ([storeKind]); a new one starts at [lastMl] (the last bottle's amount).
 */
export function initSheet(kind, original, dayMs, now, lastMl = 0) {
  if (kind === 'bottle') {
    const t = original ? original.startMs : defaultTime(dayMs, now);
    return {
      kind, storeKind: 'feeds', original, openedAt: now, day: dayKey(t), time: hhmm(t),
      ml: original ? original.bottleMl ?? 0 : lastMl > 0 ? lastMl : 40, note: original ? original.note : '',
    };
  }
  if (kind === 'feeds') {
    const running = !!original && original.endMs == null;
    const defEnd = defaultTime(dayMs, now);
    const start = original ? original.startMs : defEnd - 20 * MIN;
    const endPick = original?.endMs ?? defEnd;
    return {
      kind, original, openedAt: now, running,
      startDay: dayKey(start), startTime: hhmm(start), endTime: hhmm(endPick),
      sides: original ? original.sides : '', note: original ? original.note : '',
    };
  }
  if (kind === 'diapers') {
    const t = original ? original.timeMs : defaultTime(dayMs, now);
    return { kind, original, openedAt: now, day: dayKey(t), time: hhmm(t), pee: original ? original.pee : true, poop: original ? original.poop : false, note: original ? original.note : '' };
  }
  if (kind === 'notes') {
    const t = original ? original.timeMs : defaultTime(dayMs, now);
    return { kind, original, openedAt: now, day: dayKey(t), time: hhmm(t), text: original ? original.text : '' };
  }
  return { kind, original, openedAt: now, text: original ? original.text : '' };
}

/** What the sheet would save, plus any message to show. */
export function derive(s) {
  if (s.kind === 'bottle') {
    const t = at(s.day, s.time);
    if (t == null) return { problem: 'Pick a time', info: '' };
    const problem = t > s.openedAt + MIN ? 'That time is in the future' : '';
    const base = s.original || { id: uuid() };
    return {
      problem, info: '',
      result: { ...base, startMs: t, endMs: t, sides: '', leftMs: 0, rightMs: 0, sideSinceMs: null, note: s.note.trim(), bottleMl: s.ml },
    };
  }
  if (s.kind === 'feeds') {
    const start = at(s.startDay, s.startTime);
    if (start == null) return { problem: 'Pick a start time', info: '' };
    const end = s.running ? null : normalizeEnd(start, s.endTime);
    let problem = '';
    if (start > s.openedAt + MIN) problem = 'The start is in the future';
    else if (end != null && end - start > 12 * 3600000) problem = 'That’s more than 12 hours, check the times';
    const note = s.note.trim();
    const o = s.original;
    const result = !o
      ? { id: uuid(), startMs: start, endMs: end ?? start, sides: s.sides, leftMs: 0, rightMs: 0, sideSinceMs: null, note }
      : o.endMs == null ? editedRunning(o, start, note) : edited(o, start, end ?? start, s.sides, note);
    let info = '';
    if (end != null) {
      // A feed that was picked up again after a stop: the pause doesn't count.
      const fed = durationMs(result, end);
      const paused = end - start - fed;
      const length = Fmt.dur(fed) + (paused >= MIN ? ` (paused ${Fmt.dur(paused)})` : '');
      if (end === start) info = 'No end time, just the start';
      else if (dayKey(end) !== dayKey(start)) info = 'Ends the next day · ' + length;
      else info = 'Duration ' + length;
    }
    return { problem, info, result };
  }
  if (s.kind === 'diapers') {
    const t = at(s.day, s.time);
    if (t == null) return { problem: 'Pick a time', info: '' };
    const problem = t > s.openedAt + MIN ? 'That time is in the future' : '';
    return { problem, info: '', result: { id: s.original?.id ?? uuid(), timeMs: t, pee: s.pee, poop: s.poop, note: s.note.trim() } };
  }
  if (s.kind === 'notes') {
    const t = at(s.day, s.time);
    if (t == null) return { problem: 'Pick a time', info: '' };
    const text = s.text.trim();
    return { problem: '', info: '', empty: !text, result: { id: s.original?.id ?? uuid(), timeMs: t, text } };
  }
  const text = s.text.trim();
  const o = s.original;
  return {
    problem: '', info: '', empty: !text,
    result: { id: o?.id ?? uuid(), text, done: o?.done ?? false, createdMs: o?.createdMs ?? s.openedAt, doneMs: o?.doneMs ?? null },
  };
}

const chip = (on, act, arg, label) =>
  `<button type="button" class="chip${on ? ' on' : ''}" data-act="${act}" data-arg="${esc(arg)}">${esc(label)}</button>`;

function actions(canDelete) {
  return '<div class="actions">'
    + (canDelete ? '<button type="button" class="danger" data-act="sheet-delete">Delete</button>' : '')
    + '<span class="sp"></span><button type="button" data-act="sheet-cancel">Cancel</button>'
    + '<button type="button" class="primary" data-act="sheet-save">Save</button></div>';
}

const dateInput = (name, value) => `<input type="date" name="${name}" value="${esc(value)}" required>`;
const timeInput = (name, value) => `<input type="time" name="${name}" value="${esc(value)}" required>`;

export function sheetHtml(s) {
  let title;
  let body;
  if (s.kind === 'bottle') {
    title = `<span class="bi">${icons.bottle}</span>${s.original ? 'Edit bottle' : 'Bottle'}`;
    const step = (d, label, aria, off) => `<button type="button" class="step" data-act="bottle-step" data-arg="${d}" aria-label="${aria}"${off ? ' disabled' : ''}>${label}</button>`;
    body = '<div class="amount">' + step(-5, '−', '5 ml less', s.ml === 5)
      + `<b${s.ml > 0 ? '' : ' class="nn"'}>${s.ml > 0 ? `${s.ml} ml` : 'Amount not noted'}</b>` + step(5, '+', '5 ml more', s.ml >= 300) + '</div>'
      + '<div class="chips scroll">' + BOTTLE_AMOUNTS.map((a) => chip(s.ml === a, 'bottle-ml', String(a), String(a))).join('')
      + chip(s.ml === 0, 'bottle-ml', '0', 'Not noted') + '</div>'
      + `<div class="frow"><span class="fl">Time</span>${dateInput('day', s.day)}${timeInput('time', s.time)}</div>`
      + `<label class="field"><span>Note</span><textarea name="note" rows="2" placeholder="e.g. pumped milk">${esc(s.note)}</textarea></label>`;
  } else if (s.kind === 'feeds') {
    title = !s.original ? 'Add feed' : s.running ? 'Running feed' : 'Edit feed';
    const sides = s.sides;
    const extra = sides.length > 2 && sides !== BOTH ? chip(true, 'sheet-side', sides, sidesShort(sides)) : '';
    body = `<div class="frow"><span class="fl">Start</span>${dateInput('startDay', s.startDay)}${timeInput('startTime', s.startTime)}</div>`
      + (s.running
        ? '<p class="muted">Still running. Use Stop to end it.</p>'
        : `<div class="frow"><span class="fl">End</span>${timeInput('endTime', s.endTime)}<span class="grow"></span></div>`
          + '<p class="muted" data-derived="info"></p>'
          + '<div class="flabel">Side</div><div class="chips">'
          + chip(sides === 'L', 'sheet-side', 'L', 'Left') + chip(sides === 'R', 'sheet-side', 'R', 'Right')
          + chip(sides === BOTH, 'sheet-side', BOTH, 'Both') + chip(sides === 'LR', 'sheet-side', 'LR', 'L → R')
          + chip(sides === 'RL', 'sheet-side', 'RL', 'R → L') + chip(sides === '', 'sheet-side', '', 'Not noted') + extra
          + '</div>')
      + `<label class="field"><span>Note</span><textarea name="note" rows="2" placeholder="e.g. +1 syringe">${esc(s.note)}</textarea></label>`;
  } else if (s.kind === 'diapers') {
    title = s.original ? 'Edit diaper' : 'Add diaper';
    body = '<div class="chips big">' + chip(s.pee, 'sheet-toggle', 'pee', 'Pee') + chip(s.poop, 'sheet-toggle', 'poop', 'Poop') + '</div>'
      + `<div class="frow"><span class="fl">Time</span>${dateInput('day', s.day)}${timeInput('time', s.time)}</div>`
      + `<label class="field"><span>Note</span><textarea name="note" rows="2" placeholder="e.g. colour, rash">${esc(s.note)}</textarea></label>`;
  } else if (s.kind === 'notes') {
    title = s.original ? 'Edit note' : 'Add note';
    body = `<label class="field"><span>Note</span><textarea name="text" rows="6" placeholder="Weight, top-up, something that happened…">${esc(s.text)}</textarea></label>`
      + `<div class="frow"><span class="fl">Time</span>${dateInput('day', s.day)}${timeInput('time', s.time)}</div>`
      + '<p class="muted">Shows in the day’s timeline at this time. For reminders or questions that aren’t tied to a time, use the Notes tab.</p>';
  } else {
    title = s.original ? 'Edit note' : 'New note';
    body = `<label class="field"><span>Note</span><textarea name="text" rows="9" placeholder="e.g. Questions for the nurse">${esc(s.text)}</textarea></label>`;
  }
  return '<div class="backdrop" data-act="sheet-cancel"></div>'
    + `<form class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title.replace(/<[^>]*>/g, ''))}" onsubmit="return false"><div class="grab"></div><h2>${title}</h2>`
    + body + '<p class="error" data-derived="problem"></p>' + actions(!!s.original) + '</form>';
}

/**
 * Picking a time that hasn't come yet today means last night, so the day moves back one: at 01:30,
 * 23:00 is yesterday at 23:00. A later pick undoes that move first, so 23:00 and then 01:00 lands
 * on today again. A date changed by hand stays as chosen. Call after readSheet, with the field that
 * changed.
 */
export function pastDay(s, form, target) {
  const [dayName, timeName] = s.kind === 'feeds' ? ['startDay', 'startTime'] : ['day', 'time'];
  if (!(dayName in s) || !target?.name) return;
  if (target.name === dayName) {
    s.movedBack = false;
    return;
  }
  if (target.name !== timeName) return;
  const now = Date.now();
  let day = s.movedBack ? dayKey(addDays(parseDayKey(s[dayName]), 1)) : s[dayName];
  const t = at(day, s[timeName]);
  s.movedBack = t != null && day === dayKey(now) && t > now + MIN;
  if (s.movedBack) day = dayKey(addDays(parseDayKey(day), -1));
  if (day !== s[dayName]) {
    s[dayName] = day;
    const el = form.elements.namedItem(dayName);
    if (el) el.value = day;
  }
}

/** Copies what's typed in the sheet back into its state. */
export function readSheet(s, form) {
  const v = (name) => form.elements.namedItem(name)?.value;
  if (s.kind === 'bottle') {
    s.day = v('day') ?? s.day;
    s.time = v('time') ?? s.time;
    s.note = v('note') ?? s.note;
  } else if (s.kind === 'feeds') {
    s.startDay = v('startDay') ?? s.startDay;
    s.startTime = v('startTime') ?? s.startTime;
    if (!s.running) s.endTime = v('endTime') ?? s.endTime;
    s.note = v('note') ?? s.note;
  } else if (s.kind === 'diapers') {
    s.day = v('day') ?? s.day;
    s.time = v('time') ?? s.time;
    s.note = v('note') ?? s.note;
  } else if (s.kind === 'notes') {
    s.day = v('day') ?? s.day;
    s.time = v('time') ?? s.time;
    s.text = v('text') ?? s.text;
  } else {
    s.text = v('text') ?? s.text;
  }
}
