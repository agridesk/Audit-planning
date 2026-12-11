const clean=value=>String(value??'').replace(/[\r\n]/g,' ').trim();
const html=value=>clean(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const date=value=>value.split('-').reverse().join('-');

export async function renderProductionEcasExtension(change,references){
 const [companies,scopes]=await Promise.all([references.readTable('companies'),references.readTable('config_scopes')]);
 const companyNumber=companies.headers.indexOf('Number');
 const company=companies.rows.find(row=>row.key===change.companyUid);
 const scopeCode=scopes.headers.indexOf('ScopeCode');
 const scopeName=scopes.headers.indexOf('DisplayName');
 const scope=scopes.rows.find(row=>row.cells[scopeCode]===change.scopeCode);
 const number=clean(company?.cells[companyNumber]);
 if(!number||!scope||!clean(change.company))throw Error('PROD_ECAS_EXTENSION_RENDER_DATA_MISSING');
 const status=change.action==='EXT_APPLY'?'Verlengd':'Verlenging ingetrokken';
 const label='Overzicht auditopdrachten Ecert · '+status;
 const headings=['Status','MPS No.','Bedrijf','Scope','Vorige vervaldatum','Nieuwe vervaldatum'];
 const cells=[status,number,change.company,scope.cells[scopeName]||change.scopeCode,date(change.before),date(change.after)];
 const intro='Willen jullie deze wijziging van de vervaldatum in Ecert verwerken?';
 return {subject:label+' · '+clean(change.company),
  body:['Hallo,',intro,'',headings.join(' | '),cells.map(clean).join(' | '),'','Bedankt,','René Rombouts'].join('\n'),
  htmlBody:'<p>Hallo,</p><p>'+intro+'</p><table style="border-collapse:collapse"><thead><tr>'+
   headings.map(value=>'<th style="border:1px solid #172337;padding:8px">'+html(value)+'</th>').join('')+
   '</tr></thead><tbody><tr>'+cells.map(value=>'<td style="border:1px solid #172337;padding:8px">'+html(value)+'</td>').join('')+
   '</tr></tbody></table><p>Bedankt,<br>René Rombouts</p>'};
}
