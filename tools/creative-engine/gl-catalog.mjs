// Import metadata from an operator-installed, version-pinned official package.
// This does not execute shader source or automatically approve any effect.
export function catalogFromPackage(entries){
 if(!Array.isArray(entries)||entries.length>2000)throw new Error('Unsupported GL catalog')
 const seen=new Set()
 return entries.map(item=>{
  if(!item||typeof item.name!=='string'||!item.name.trim()||item.name.length>120||seen.has(item.name))throw new Error('Invalid or duplicate transition name')
  seen.add(item.name)
  const license=typeof item.license==='string'?item.license:'unknown'
  return {name:item.name,author:typeof item.author==='string'?item.author:null,license,params:Object.keys(item.paramsTypes||{}),reviewStatus:'unreviewed',renderEnabled:false}
 })
}
export async function loadOfficialCatalog(){
 const mod=await import('gl-transitions')
 return catalogFromPackage(mod.default)
}
