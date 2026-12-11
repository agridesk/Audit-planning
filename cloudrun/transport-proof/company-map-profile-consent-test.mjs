import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const source = await readFile(new URL('./company-map.js', import.meta.url), 'utf8');
const key = 'ams20_google_maps_choice';
const profile = new Map();
const openTab = () => {
  const elements = new Map();
  const elementsById = id => {
    if (!elements.has(id)) elements.set(id, {
      value: '', hidden: ['map', 'fit'].includes(id),
      addEventListener() {}, replaceChildren() {}
    });
    return elements.get(id);
  };
  const localStorage = {getItem: name => profile.get(name) ?? null, setItem: (name, value) => profile.set(name, value)};
  const handlers = {};
  const window = {addEventListener: (name, handle) => { handlers[name] = handle; }};
  let mapsRequests = 0;
  const fetch = async path => {
    if (path === '/api/v1/manager/maps-config') {
      mapsRequests += 1;
      return {ok: true, json: async () => ({apiKey: 'fixture'})};
    }
    return {ok: false};
  };
  const document = {
    getElementById: elementsById,
    createElement: () => ({}),
    head: {append: () => window.amsCompanyMapReady()}
  };
  const google = {maps: {Map: class {}, InfoWindow: class { close() {} }}};
  runInNewContext(source, {document, fetch, window, localStorage, google});
  return {
    id: elementsById,
    mapsRequests: () => mapsRequests,
    updatePreference: value => handlers.storage({key, newValue: value, storageArea: localStorage})
  };
};
const finishLoading = () => new Promise(resolve => setImmediate(resolve));
const first = openTab();
assert.equal(first.mapsRequests(), 0);
await first.id('allow').onclick();
assert.equal(first.id('map').hidden, false);
assert.equal(profile.get(key), 'allow');
const second = openTab();
await finishLoading();
assert.equal(second.mapsRequests(), 1);
assert.equal(second.id('map').hidden, false);
second.id('decline').onclick();
assert.equal(second.id('map').hidden, true);
assert.equal(profile.get(key), 'decline');
first.updatePreference('decline');
assert.equal(first.id('map').hidden, true);
const third = openTab();
assert.equal(third.mapsRequests(), 0);
assert.equal(third.id('map').hidden, true);
assert.equal(third.id('mapStatus').textContent, 'Google Maps is off.');
console.log('PASS: consent is reused across tabs, revocation propagates, and new tabs do not request Maps after revocation.');
