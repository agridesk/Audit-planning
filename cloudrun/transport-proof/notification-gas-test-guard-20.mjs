import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../../NotificationBuilder.js',import.meta.url),'utf8');
const start=source.indexOf('function Notification20_assertLegacyWriteAuthority_(');
const end=source.indexOf('function NB_queueNotification_(',start);
assert.ok(start>=0&&end>start,'legacy notification guard missing');
export function installNotificationGasTestGuard20(context){
 runInNewContext(source.slice(start,end),context);
}
