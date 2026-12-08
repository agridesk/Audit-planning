const clean=value=>String(value??'').trim();
const withoutTrailingEmpty=values=>{
 const result=values.slice();
 while(result.length&&result.at(-1)==='')result.pop();
 return result;
};

const hoursHeader=header=>/^duration scope_(?:0[1-9]|1[0-9]|20)$|^(?:total audit time in hours|total time in hours|required hours|total hours|hours planned|planned hours)$/i.test(header);
function canonicalHours(value){
 if(typeof value==='number'&&Number.isFinite(value)&&value>=0)return String(value);
 if(typeof value!=='string')return null;
 const text=value.trim();
 if(!/^\d+(?:\.\d+|,\d{1,2})?$/.test(text))return null;
 const [whole,fraction='']=text.replace(',','.').split('.');
 const integer=whole.replace(/^0+(?=\d)/,'');
 const decimal=fraction.replace(/0+$/,'');
 return decimal?integer+'.'+decimal:integer;
}

export function canonicalPlanningRowMatches20(snapshot,preview){
 if(!Array.isArray(snapshot?.headers)||!Array.isArray(preview?.canonicalSnapshot?.headers)||
    !Array.isArray(snapshot?.row)||!Array.isArray(preview?.sourceRowBefore))return false;
 const headers=withoutTrailingEmpty(snapshot.headers.map(clean));
 const otherHeaders=withoutTrailingEmpty(preview.canonicalSnapshot.headers.map(clean));
 if(JSON.stringify(headers)!==JSON.stringify(otherHeaders))return false;
 const row=withoutTrailingEmpty(snapshot.row);
 const otherRow=withoutTrailingEmpty(preview.sourceRowBefore);
 if(row.length!==otherRow.length)return false;
 return row.every((value,index)=>{
  const other=otherRow[index];
  if(JSON.stringify(value)===JSON.stringify(other))return true;
  if(!hoursHeader(headers[index]||''))return false;
  const hours=canonicalHours(value);
  return hours!==null&&hours===canonicalHours(other);
 });
}
