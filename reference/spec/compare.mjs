import {solve} from './solver.ts'
import assert from 'node:assert/strict'
let seed=17
const rand=n=>(seed=(1664525*seed+1013904223)>>>0)%n
const less=(a,b)=>{for(let i=0;i<6;i++)if(a[i]!=b[i])return a[i]<b[i];return false}
for(let trial=0;trial<300;trial++){
 const P=Array.from({length:3},(_,i)=>({id:String(i),skills:i===1?['x']:['x','y'],open:[[0,1000]],busy:[],leave:[],used:0,max:120+60*rand(4),target:60*rand(3),rest:15*rand(3),history:rand(4),last:rand(5)}))
 const S=Array.from({length:5},(_,i)=>{let a=rand(10)*30;return {id:String(i),a,b:a+60,pause:0,skill:rand(3)?'x':'y',hard:rand(3)>0,old:rand(3)?undefined:String(rand(3)),cost:[rand(3),rand(3),rand(3)]}})
 let best
 outer:for(let k=0;k<1024;k++){
  const loads=[0,0,0],h=P.map(p=>p.history),v=[0,0,0,0,0,0]
  for(let i=0;i<5;i++){
   const j=(k>>(2*i))&3,s=S[i],p=P[j]
   if(s.old!==undefined&&Number(s.old)!==j)v[1]++
   if(j===3){v[0]++;continue}
   loads[j]+=60
   if(!p.skills.includes(s.skill)||loads[j]>p.max)continue outer
   for(let z=0;z<i;z++)if(((k>>(2*z))&3)===j&&Math.abs(s.a-S[z].a)<60+p.rest)continue outer
   if(s.hard){h[j]++;v[5]+=p.last}
   v[4]+=s.cost[j]
  }
  for(let j=0;j<3;j++){v[2]+=Math.abs(loads[j]-P[j].target);v[3]+=h[j]*h[j]}
  if(!best||less(v,best))best=v
 }
 assert.deepEqual(solve(P,S).score,best)
}
console.log('300 exhaustive cross-checks passed')
