export const titleCase=(v:string)=>v.replaceAll('_',' ').replace(/\b\w/g,m=>m.toUpperCase())
/** Singular/plural for rendered counts: pluralise(1, 'page') → 'page', pluralise(2, 'page') → 'pages'. Pass an explicit plural when it is not the singular + 's' (e.g. 'unclassified'). */
export const pluralise=(count:number,singular:string,plural?:string)=>count===1?singular:(plural??`${singular}s`)
export const formatDate=(v:string)=>new Intl.DateTimeFormat('en-GB',{dateStyle:'medium'}).format(new Date(v))
export const formatDateTime=(v:string)=>new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short'}).format(new Date(v))
export const scoreTone=(n:number)=>n>=90?'excellent':n>=80?'good':n>=60?'needs-attention':'critical'

export const formatDuration=(ms:number):string=>{
  if(!Number.isFinite(ms)||ms<0) return '—'
  if(ms===0) return '0 ms'
  if(ms<1000) return `${Math.round(ms)} ms`
  const seconds=Math.round(ms/100)/10
  if(seconds<60) return `${Number.isInteger(seconds)?seconds:seconds.toFixed(1)} s`
  const totalSeconds=Math.round(ms/1000)
  const minutes=Math.floor(totalSeconds/60)
  if(minutes>=60) return `${Math.floor(minutes/60)} h ${minutes%60} min`
  return `${minutes} min ${totalSeconds%60} s`
}
