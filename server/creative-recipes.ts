export const EFFECTS = ['fade','wipeleft','wiperight','wipeup','wipedown','slideleft','slideright','circleopen','circleclose','pixelize','dissolve','radial','smoothleft','smoothright'] as const
export type SavedCreativeRecipe = { id:string; referenceId:string; transition:string; overlapSeconds:number; evidenceTimecodesMs:number[]; shotPlan:string; reviewStatus:'draft'|'reviewed'; rightsStatus:'unverified'|'cleared' }
export function normalizeCreativeRecipe(value:unknown,referenceId:string,id:string):SavedCreativeRecipe{
 if(!value||typeof value!=='object')throw new Error('Ungültiges Rezept')
 const r=value as Record<string,unknown>
 if(typeof r.transition!=='string'||!EFFECTS.some(e=>e===r.transition))throw new Error('Unbekannter Effekt')
 if(typeof r.overlapSeconds!=='number'||!Number.isFinite(r.overlapSeconds)||r.overlapSeconds<.1||r.overlapSeconds>2)throw new Error('Ungültige Dauer')
 const evidence=r.evidenceTimecodesMs??[]
 if(!Array.isArray(evidence)||evidence.length>20||evidence.some(x=>typeof x!=='number'||!Number.isInteger(x)||x<0||x>180000))throw new Error('Ungültiger Timecode')
 return {id,referenceId,transition:r.transition,overlapSeconds:r.overlapSeconds,evidenceTimecodesMs:[...new Set(evidence as number[])],shotPlan:typeof r.shotPlan==='string'?r.shotPlan.trim().slice(0,2000):'',reviewStatus:'draft',rightsStatus:'unverified'}
}
