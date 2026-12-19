const vm=require('vm'),fs=require('fs'),assert=require('assert'),el={};let context={assert,console,location:{hash:''},history:{replaceState(){}},window:{scrollTo(){}},localStorage:{},clearTimeout(){},setTimeout(){},document:{getElementById(id){return el[id]??={close(){},showModal(){}}}}}
vm.runInNewContext(fs.readFileSync('sarv/dist/app.js','utf8')+`
assert.equal(gap(),1);assert.equal(urgent(),3);assert.equal(candidates(28,s.a)[0],2);assert.equal(candidates(28,s.a).length,1)
for(let i=0;i<29;i++){if(s.a[i]>=0)assert(!reason(i,s.a[i]));openSlot(i);assert(!$('modal').innerHTML.includes('undefined'))}
autoPlan();assert($('modal').innerHTML.includes('نیما'));assign(28,2,true);assert.equal(gap(),0);assert.equal(hours(2),17);restore();assert.equal(gap(),1);publish();assert($('modal').innerHTML.includes('disabled'));go(0);for(let i=2;i<=6;i++)extra(i);decide(1);fix();order(0);showTasks();go(1);toggleGap();assert($('main').innerHTML.includes('انتخاب نیرو'));console.log('PASS')
`,context)
