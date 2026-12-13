const fs=require('fs');
const order=['importer','luau','luaulib','rbxtypes','rbxinstance','rbxservices','physics','renderer','mapper','diag','input','game'];
let src=order.map(n=>fs.readFileSync(__dirname+'/../src/'+n+'.js','utf8')).join('\n;\n');
src=src.replace(/self\.onmessage[\s\S]*$/m,m=>m); 
const body=src+`\nreturn {importFile,mapProject,analyzeProject,Game,XmlStream,RbxlxBuilder};`;
let api;
try{ api=new Function('self','window','document','localStorage','navigator',body)({}, {}, {}, {}, {}); }catch(e){console.log('LOAD FAIL',e.stack.split('\n').slice(0,6).join('\n'));process.exit(1);}
console.log('loaded',Object.keys(api));
(async()=>{
 const f=new File([fs.readFileSync(__dirname+'/sample.rbxlx')],'sample.rbxlx');
 const msgs=[]; let res;
 try{ res=await api.importFile(f,m=>msgs.push(m)); }catch(e){console.log('IMPORT FAIL',e.stack);process.exit(1);}
 
 const logs=[];
 const stubR={canvas:{clientWidth:800,clientHeight:600},list:[],add(p){p.rend={};},remove(p){p.rend=null},update(){},worldToScreen(){return null},rayFromScreen(){return {o:[0,10,0],d:[0,-1,0]}},render(){}};
 const stubI={mouse:{x:0,y:0},moveX:0,moveY:0,cbs:[],setEnabled(){},setInteract(){},consumeLook(){return [0,0]},consumeZoom(){return 0},jump(){return false}};
 let g;
 try{ g=new api.Game(res,{renderer:stubR,input:stubI,log:(l,t,r)=>logs.push(l+'['+(r||'')+'] '+t)}); }catch(e){console.log('GAME CTOR FAIL',e.stack);process.exit(1);}
 console.log('analysis keys',Object.keys(g.rep.analysis));
 try{ g.start(); for(let i=0;i<120;i++) g.tick(1/60); }catch(e){console.log('RUN FAIL',e.stack);}
 console.log(logs.join('\n'));
 const ct=g.ctrls[0]; console.log('char', ct&&[ct.x.toFixed(2),ct.y.toFixed(2),ct.z.toFixed(2),ct.grounded]);
 console.log(JSON.stringify(g.rep.analysis.scripts||null).slice(0,400));

})();
