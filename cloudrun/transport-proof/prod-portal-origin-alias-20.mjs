export function createProdPortalOriginAlias20(runtime, aliasUrl) {
 if (runtime.isDev || !runtime.firestoreOnly || !aliasUrl) return () => true;
 const alias = new URL(aliasUrl);
 const canonical = new URL(runtime.origin);
 if (alias.protocol !== 'https:' || alias.origin !== aliasUrl || alias.port || alias.host === canonical.host)
  throw Error('AMS_PROD_PORTAL_ALIAS_INVALID');

 return function applyProdPortalOriginAlias(req) {
  const {headers, method} = req;
  if (headers.host !== alias.host) return true;
  const readOnly = method === 'GET' || method === 'HEAD';
  if (headers.origin !== alias.origin && (!readOnly || headers.origin !== undefined)) return false;

  // The public alias is verified above. Give the existing portal and
  // localhost proxies the canonical pair they use for their origin checks.
  headers.host = canonical.host;
  if (headers.origin !== undefined) headers.origin = canonical.origin;
  return true;
 };
}
