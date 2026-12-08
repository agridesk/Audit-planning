import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('./manager-portal.js', import.meta.url), 'utf8');
const hoursEditor = source.slice(source.indexOf(' var hoursOriginal=selected.planningLimitationsHours'), source.indexOf(' var hoursError=el'));

function openEditor(hours) {
  const pending = {};
  const editor = runInNewContext(hoursEditor + '\n;({start,end})', {
    selected: {planningLimitationsHours: hours},
    pending,
    refreshSave() {},
    hoursError: {},
    el() {
      return {
        value: '',
        style: {},
        options: [],
        replaceChildren() { this.value = ''; this.options = []; },
        appendChild(option) { this.options.push(option); }
      };
    }
  });
  return {...editor, pending};
}

test('company planning hours survive edit, save and reopening', () => {
  const editor = openEditor('09:00-17:15');
  assert.equal(editor.end.value, '17:15');
  editor.end.value = '17:30';
  editor.end.onchange();
  const change = editor.pending['Audit planning limitations - hours'];
  assert.equal(change.expected, '09:00-17:15');
  assert.equal(change.value, '09:00-17:30');
  assert.equal(openEditor(change.value).end.value, '17:30');
});

test('legacy end times survive reopening and changing the start where valid', () => {
  const editor = openEditor('09:00-17:35');
  assert.equal(editor.end.value, '17:35');
  editor.start.value = '09:15';
  editor.start.onchange();
  assert.equal(editor.end.value, '17:35');
  editor.start.value = '17:45';
  editor.start.onchange();
  assert.equal(editor.end.value, '18:00');
  assert.equal(openEditor('').end.value, '');
});
