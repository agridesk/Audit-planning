import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const server=readFileSync(new URL('./server-r15.js',import.meta.url),'utf8');
const withCompanyMap=server.match(/function withCompanyMapNavigation20\(html\) \{[\s\S]+?\n\}/)[0];
const map=readFileSync(new URL('./company-map.html',import.meta.url),'utf8').replace(/\r\n/g,'\n');
const css=html=>html.split('\n').filter(line=>/^(header\.portal-header20|\.portal-header20)/.test(line));
assert.match(map,/href="\/company-map" aria-current="page">Company map<\/a>/);
assert.match(map,/<h1>Company map<\/h1>/);
for(const [name,section] of [
 ['availability-my-calendar-20.html','Availability'],
 ['availability-manager-calendar-20.html','Availability'],
 ['notification-manager-20.html','Notifications'],
 ['rotation-manager-20.html','Rotation']
]){
 const html=readFileSync(new URL('./'+name,import.meta.url),'utf8').replace(/\r\n/g,'\n');
 assert.match(html,/data-portal-section="grid" href="\/">Grid<\/a>/,name+' must return to grid');
 assert.ok(server.includes("withCompanyMapNavigation20(await readFile(new URL('./"+name+"'"));
 function render(firestoreOnly){
  return vm.runInNewContext(withCompanyMap+'\nwithCompanyMapNavigation20(html)',{html,runtime:{firestoreOnly}});
 }
 const rendered=render(true);
 assert.match(rendered,/Companies<\/a>\n<a [^>]+href="\/company-map">Company map<\/a>\n<a [^>]+href="\/rotation"/);
 assert.ok(rendered.includes('aria-current="page">'+section+'</a>'));
 assert.doesNotMatch(render(false),/href="\/company-map"/);
 if(section!=='Availability')assert.deepEqual(css(html),css(map),name+' must share standard header styling');
}
const script=readFileSync(new URL('./manager-portal.js',import.meta.url),'utf8');
new vm.Script(script);
for(const term of ['ams-fase12-grid-return','sessionStorage.setItem(GRID_RETURN_STATE_KEY20','takeGridReturnState20()','restoreGridReturnState20(gridReturnState20)','grid4:JSON.parse','selected:selectionIds()']){
 assert(script.includes(term),'Missing grid state persistence: '+term);
}
console.log('PASS Fase 1.2 uniform back navigation and grid-state restoration contract');

const rotationJs=readFileSync(new URL('./rotation-manager-20.js',import.meta.url),'utf8');
assert(!rotationJs.includes("back.removeAttribute('href')"),'Auditor Rotation must retain the grid link');
assert(!rotationJs.includes('Close My Rotation'),'Role initialization must not replace standard back label');
