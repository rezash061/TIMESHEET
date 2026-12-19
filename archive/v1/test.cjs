const fs=require('fs'),vm=require('vm'),assert=require('assert')
let el={view:{},guide:{},roles:{}},document={getElementById:id=>el[id]}
vm.runInNewContext(fs.readFileSync('ux/UX-Atlas.html','utf8').split('<script>')[1].split('</script>')[0]+`
let count=0;for(let i=0;i<3;i++){change(i);F.forEach(([r,n,l],j)=>{if(r!==R[i])return;flow=j;l.split(' ').forEach((x,k)=>{move(k);assert($('view').innerHTML.includes(D[x][3]));assert(!$('view').innerHTML.includes('undefined'));count++})});D.forEach(([r],j)=>{if(r!==R[i])return;pick(j);alt=true;draw();assert($('view').innerHTML.includes(D[j][6]))});mode=2;draw();assert(!$('guide').hidden)}console.log(count,'steps',D.length,'screens')`,{document,assert,console})
