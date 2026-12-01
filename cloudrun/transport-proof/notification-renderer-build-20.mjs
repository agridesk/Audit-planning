import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const files=['NotificationBuilder.js','NotificationRenderer_SharedHtmlHelpers.js',
 'NotificationRenderer_ManagerToAuditorPlanning.js','NotificationRenderer_AuditorToManagerApproval.js',
 'NotificationRenderer_LifecycleDigest.js','NotificationRenderer_PlanningToClientDigest.js',
 'NotificationRenderer_ApprovalOperational.js','CB_Extension_Notifications_20.js'];
export const notificationRendererSources20=()=>Object.fromEntries(files.map(name=>
 [name,readFileSync(new URL('../../'+name,import.meta.url),'utf8').replace(/\r\n/g,'\n')]));
if(process.argv[1]===fileURLToPath(import.meta.url))
 writeFileSync(new URL('./notification-renderer-sources-20.json',import.meta.url),
  JSON.stringify(notificationRendererSources20(),null,2)+'\n');
