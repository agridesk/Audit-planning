import {readFileSync} from 'node:fs';

const dialogs=readFileSync(new URL('./portal-dialogs-20.html',import.meta.url),'utf8');
const footer=`<footer class="ams-portal-ownership" aria-label="Portal ownership">
 <p>Portal owner: <strong>René Rombouts</strong>. Agri Quality Assurance is authorised to use this portal until further notice.</p>
 <details><summary>Cookies and browser storage</summary>
 <p>The portal uses sign-in cookies and a browser identifier for authentication and security.
 Select “Remember me” at sign-in to stay signed in on this device for up to 14 days.
 Google Maps is optional. It loads only if you allow it for this browser session.</p>
 <div class="ams-dialog-actions"><button type="button" data-ams-maps="decline">Decline Google Maps</button><button type="button" data-ams-maps="allow">Allow Google Maps</button></div></details>
 </footer>`;

export function decoratePortalHtml20(html){
 return String(html).replace(/<\/head>/i,()=>dialogs+'</head>').replace(/<\/body>/i,()=>footer+'</body>');
}
