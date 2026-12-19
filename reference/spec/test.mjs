import {solve,reasons} from './solver.ts'
import assert from 'node:assert/strict'
const p={id:'a',skills:['bar','hall'],open:[[0,11000]],leave:[],busy:[],used:0,max:900,target:180,rest:0,history:0,last:0}
const b={...p,id:'b',skills:['hall']}
const s={id:'1',skill:'hall',a:1080,b:1260,pause:0,hard:true}
const t={...s,id:'2',skill:'bar'}
assert.deepEqual(solve([p,b],[s,t]).plan,{'1':'b','2':'a'})
assert.equal(solve([p],[s,t]).score[0],1)
assert.equal(solve([p],[{...s,lock:'a'},{...t,lock:'a'}]).status,'infeasible')
assert.equal(solve([{...p,history:3},b],[s]).plan[1],'b')
assert.equal(solve([p,b],[{...s,old:'b',cost:{a:0,b:2}}]).plan[1],'b')
assert.equal(solve([p,b],[{...s,cost:{a:2,b:0}}]).plan[1],'b')
assert.deepEqual(reasons({...p,busy:[[900,1080]]},s),[])
assert.deepEqual(reasons({...p,busy:[[900,1080]],rest:1},s),['busy/rest'])
assert.deepEqual(reasons({...p,leave:[[1440,1500]]},{...s,b:1500}),['leave'])
assert.equal(solve([{...p,open:[[0,1200]]},{...b,busy:[[900,1260]]}],[s]).plan[1],null)
assert.equal(solve([p],[s],1).status,'unknown')
assert.equal(solve([p],[s],2).status,'feasible')
assert.deepEqual(reasons({...p,max:179},s),['cap'])
assert.deepEqual(reasons({...p,max:179},{...s,pause:1}),[])
console.log('14 assertions passed')
