import assert from 'node:assert/strict';
import {completedPlannedHours20} from './planning-model-c-native-complete-20.js';

const first = {date:'2027-03-08',start:'09:00',end:'14:00'};
const second = {date:'2027-03-09',start:'09:00',end:'13:00'};
assert.equal(completedPlannedHours20({},[first,second]),9);
assert.equal(completedPlannedHours20({completedPlannedHours:5,hoursDedicated:5.25}),5);

const archived = {headers:['Hours planned','Planning JSON'],row:[0,JSON.stringify({blocks:[first]})]};
assert.equal(completedPlannedHours20(archived),5);
assert.equal(completedPlannedHours20(archived,[first,second]),9);
assert.equal(completedPlannedHours20({headers:['Hours planned'],row:[5]}),null);
assert.equal(completedPlannedHours20({},[first,{start:'13:00',end:'12:00'}]),null);
