// One branch, one roster week. Integer minutes relative to week start.
// busy includes adjacent weeks. used counts only fixed work owned by this week.
export type Span=[number,number]
export type Person={id:string,skills:string[],open:Span[],leave:Span[],busy:Span[],used:number,max:number,target:number,rest:number,history:number,last:number}
export type Slot={id:string,skill:string,a:number,b:number,pause:number,hard:boolean,old?:string,lock?:string,cost?:Record<string,number>}
const conflict=(a:number,b:number,[x,y]:Span,r=0)=>a<y+r&&x<b+r
const duration=(s:Slot)=>s.b-s.a-s.pause
export function reasons(p:Person,s:Slot){
 const z:string[]=[]
 if(!p.skills.includes(s.skill))z.push('skill')
 if(!p.open.some(([x,y])=>x<=s.a&&y>=s.b))z.push('availability')
 if(p.leave.some(t=>conflict(s.a,s.b,t)))z.push('leave')
 if(p.busy.some(t=>conflict(s.a,s.b,t,p.rest)))z.push('busy/rest')
 if(p.used+duration(s)>p.max)z.push('cap')
 return z
}
function cmp(x:number[],y:number[]){
 for(let i=0;i<x.length;i++)if(x[i]!==y[i])return x[i]-y[i]
 return 0
}
export function solve(people:Person[],slots:Slot[],limit=100000){
 const P=people.map(p=>structuredClone(p)).sort((a,b)=>a.id.localeCompare(b.id,'en'))
 const S=slots.map(s=>({s,C:P.filter(p=>!reasons(p,s).length&&(!s.lock||s.lock===p.id))}))
 .sort((x,y)=>Number(!!y.s.lock)-Number(!!x.s.lock)||x.C.length-y.C.length||x.s.a-y.s.a||x.s.id.localeCompare(y.s.id,'en'))
 let nodes=0,cut=false,best:number[]|undefined,plan:Record<string,string|null>|undefined
 const cur:Record<string,string|null>={}
 function visit(i:number,empty:number,change:number,pref:number,age:number){
  if(nodes>=limit){cut=true;return}
  nodes++
  if(best&&cmp([empty,change],best)>0)return
  if(i===S.length){
   const sum=(f:(p:Person)=>number)=>P.reduce((a,p)=>a+f(p),0)
   const score=[empty,change,sum(p=>Math.abs(p.used-p.target)),sum(p=>p.history**2),pref,age]
   if(!best||cmp(score,best)<0){best=score;plan={...cur}}
   return
  }
  const {s,C}=S[i]
  for(const p of C){
   if(cut)return
   if(reasons(p,s).length)continue
   p.used+=duration(s); p.busy.push([s.a,s.b]); if(s.hard)p.history++
   cur[s.id]=p.id
   visit(i+1,empty,change+Number(!!s.old&&s.old!==p.id),pref+(s.cost?.[p.id]??1),age+(s.hard?p.last:0))
   p.used-=duration(s);p.busy.pop();if(s.hard)p.history--
  }
  if(!s.lock&&!cut){cur[s.id]=null;visit(i+1,empty+1,change+Number(!!s.old),pref,age)}
 }
 visit(0,0,0,0,0)
 return {plan,score:best,nodes,status:cut?(best?'feasible':'unknown'):(best?'optimal':'infeasible')}
}
