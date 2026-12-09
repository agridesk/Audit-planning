/** In-process bridge between the layered servers for the manager Grid.
 * r15 owns the Firestore store; r4 owns the Grid builder. Neither imports the other.
 */
let firestoreAuditSource=null,gridBuilder=null;
export function setFirestoreGridAuditSource20(source){
 if(source!==null&&typeof source!=='function')throw Error('GRID_SOURCE_INVALID');
 firestoreAuditSource=source;
}
export const firestoreGridAuditSource20=()=>firestoreAuditSource;
export function setManagerGridBuilder20(builder){
 if(typeof builder!=='function')throw Error('GRID_BUILDER_INVALID');
 gridBuilder=builder;
}
export const managerGridBuilder20=()=>gridBuilder;
let archivedGridBuilder=null;
export function setArchivedGridBuilder20(builder){
 if(typeof builder!=='function')throw Error('ARCHIVED_GRID_BUILDER_INVALID');
 archivedGridBuilder=builder;
}
export const archivedGridBuilder20=()=>archivedGridBuilder;
// Reference tables (Config_Scopes, Companies, Auditors) from Firestore; resolves to sheetsBatchGet-shaped [{values}x3].
let referenceSource=null;
export function setFirestoreGridReferenceSource20(source){
 if(source!==null&&typeof source!=='function')throw Error('GRID_REFERENCE_SOURCE_INVALID');
 referenceSource=source;
}
export const firestoreGridReferenceSource20=()=>referenceSource;

let obligationSource=null;
export function setFirestoreGridObligationSource20(source){
 if(typeof source!=='function')throw Error('GRID_OBLIGATION_SOURCE_INVALID');
 obligationSource=source;
}
export const firestoreGridObligationSource20=()=>obligationSource;

let toolkitBaseSource=null;
export function setFirestoreToolkitBaseSource20(source){
 if(typeof source!=='function')throw Error('TOOLKIT_SOURCE_INVALID');
 toolkitBaseSource=source;
}
export const firestoreToolkitBaseSource20=()=>toolkitBaseSource;

let toolkitRotationBuilder=null;
export function setFirestoreToolkitRotationBuilder20(builder){
 if(typeof builder!=='function')throw Error('TOOLKIT_ROTATION_BUILDER_INVALID');
 toolkitRotationBuilder=builder;
}
export const firestoreToolkitRotationBuilder20=()=>toolkitRotationBuilder;

let scopeDependenciesSource=null;
export function setFirestoreScopeDependenciesSource20(source){
 if(typeof source!=='function')throw Error('SCOPE_DEPENDENCIES_SOURCE_INVALID');
 scopeDependenciesSource=source;
}
export async function readFirestoreScopeDependencies20(){
 if(!scopeDependenciesSource)throw Error('SCOPE_DEPENDENCIES_FIRESTORE_UNAVAILABLE');
 return scopeDependenciesSource();
}

let nativeSinglePlanSource=null,nativeSinglePlanPreflight=null;
export function setNativeSinglePlanSource20(reader){
 if(typeof reader!=='function')throw Error('MODEL_C_NATIVE_PLAN_SOURCE_INVALID');
 nativeSinglePlanSource=reader;
}
export function setNativeSinglePlanPreflight20(preflight){
 if(typeof preflight!=='function')throw Error('MODEL_C_NATIVE_PLAN_PREFLIGHT_INVALID');
 nativeSinglePlanPreflight=preflight;
}
export async function nativeSinglePlanSource20(input){
 if(!nativeSinglePlanSource)throw Error('MODEL_C_NATIVE_PLAN_SOURCE_UNAVAILABLE');
 return nativeSinglePlanSource(input);
}
export async function nativeSinglePlanPreflight20(input){
 if(!nativeSinglePlanPreflight)throw Error('MODEL_C_NATIVE_PLAN_PREFLIGHT_UNAVAILABLE');
 return nativeSinglePlanPreflight(input);
}
