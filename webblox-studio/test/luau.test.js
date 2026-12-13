const fs=require('fs'),path=require('path');
const src=['luau.js','luaulib.js'].map(f=>fs.readFileSync(path.join(__dirname,'../src',f),'utf8')).join('\n');
const mod=new Function(src+'\nreturn {VM,installStdlib,LuaTable,LuaError,KillError,parseLuau,LuaSyntaxError};')();
const {VM,installStdlib,LuaTable}=mod;
let pass=0,fail=0;
function run(code,{steps}={}){
  const out=[];const errs=[];
  const vm=new VM({onPrint:(l,t)=>out.push(t),onError:(m)=>errs.push(m),limits:steps?{steps}:{}});
  installStdlib(vm);
  let fn; try{fn=vm.load(code,'t');}catch(e){return {out,errs:[e.message],vm};}
  vm.spawn(fn,[]);
  for(let i=0;i<200;i++) vm.step(0.1);
  return {out,errs,vm};
}
function t(name,code,expected,opts){
  const r=run(code,opts); const got=r.out.join('\n')+(r.errs.length?(r.out.length?'\n':'')+'ERR:'+r.errs.join('|'):'');
  if(got===expected){pass++;} else {fail++;console.log('FAIL',name,'\n  expected:',JSON.stringify(expected),'\n  got:     ',JSON.stringify(got));}
}
t('arith','print(1+2*3, 10/4, 7//2, -7%3, 2^10, "a".."b"..1)','7\t2.5\t3\t2\t1024\tab1');
t('closures','local function mk() local n=0 return function() n+=1 return n end end local f=mk() f() print(f(), f())','2\t3');
t('loopcapture','local fs={} for i=1,3 do fs[i]=function() return i end end print(fs[1](),fs[2](),fs[3]())','1\t2\t3');
t('metatables','local V={} V.__index=V V.__add=function(a,b) return setmetatable({x=a.x+b.x},V) end function V.new(x) return setmetatable({x=x},V) end function V:get() return self.x end print((V.new(1)+V.new(2)):get())','3');
t('varargs','local function f(...) return select("#",...), ... end print(f(1,nil,3))','3\t1\tnil\t3');
t('continue','for i=1,5 do if i%2==0 then continue end io=i print(i) end','1\n3\n5');
t('compound','local s="a" s..="b" local n=5 n*=2 n-=1 n//=2 print(s,n)','ab\t4');
t('ifexp','local x=5 print(if x>3 then "big" elseif x>1 then "mid" else "small", if x<3 then 1 else 2)','big\t2');
t('interp','local n="W" print(`hi {n} {1+2}!`)','hi W 3!');
t('types','type Point={x:number,y:number} local function f(a:number, b:string?):number return a end local x:number=f(3,"x") print(x :: number)','3');
t('pcall','local ok,e=pcall(function() error("boom") end) print(ok,e) print(pcall(error,{1}))','false\tt:1: boom\nfalse\ttable: 0x1028');
t('errtype','local ok,e=pcall(function() local x=nil; return x.y end) print(ok,e)','false\tt:1: attempt to index nil with \'y\'');
t('strings','print(("Hello"):upper(), #"abc", string.format("%5.2f|%d|%s|%x|%05d",3.14159,42,"s",255,42), ("a,b,c"):split(","))','HELLO\t3\t 3.14|42|s|ff|00042\ttable: 0x1050');
t('patterns','print(string.find("hello world","o w"), string.match("key=val","(%w+)=(%w+)"), string.gsub("hello","l","L"), ("x1y22z"):gsub("%d+",function(d) return "<"..d..">" end))','5\tkey\theLLo\tx<1>y<22>z\t2');
t('gmatch','for w in string.gmatch("one two  three","%a+") do print(w) end','one\ntwo\nthree');
t('table','local t={3,1,2} table.sort(t) table.insert(t,4) table.insert(t,1,0) print(table.concat(t,","), #t, table.remove(t), table.unpack({1,2,3}))','0,1,2,3,4\t5\t4\t1\t2\t3');
t('sortcmp','local t={"b","c","a"} table.sort(t,function(a,b) return a>b end) print(table.concat(t))','cba');
t('pairs','local t={a=1,b=2,10,20} local n=0 for k,v in pairs(t) do n+=v end print(n) for i,v in ipairs(t) do io=0 end print(next({}))','33\nnil');
t('genfor-direct','local t={5,6} for i,v in t do print(i,v) end','1\t5\n2\t6');
t('coroutine','local co=coroutine.create(function(a) local b=coroutine.yield(a+1) return b*2 end) print(coroutine.resume(co,1)) print(coroutine.resume(co,10)) print(coroutine.resume(co)) print(coroutine.status(co))','true\t2\ntrue\t20\nfalse\tcannot resume dead coroutine\ndead');
t('wrap','local g=coroutine.wrap(function() for i=1,3 do coroutine.yield(i) end end) print(g(),g(),g())','1\t2\t3');
t('taskwait','task.spawn(function() print("a") task.wait(1) print("b") end) print("c")','a\nc\nb');
t('taskdelay','task.delay(0.5,function() print("d") end) print("x")','x\nd');
t('wait-in-co','local co=coroutine.create(function() task.wait(1) print("woke") end) coroutine.resume(co) print("after")','after\nwoke');
t('recursion','local function fib(n) if n<2 then return n end return fib(n-1)+fib(n-2) end print(fib(20))','6765');
t('stackoverflow','local function f() return 1+f() end local ok,e=pcall(f) print(ok,e)','false\tt:1: stack overflow');
t('infinite-loop-killed','while true do end print("never")','ERR:Script exhausted execution time (limite de passos)',{steps:1e6});
t('mathfn','print(math.floor(3.7),math.max(1,5,3),math.clamp(15,0,10),math.sign(-3),math.round(2.5),math.huge)','3\t5\t10\t-1\t3\tinf');
t('numfmt','print(1e15, 0.1, 100, 1/3, 2^53, -0.5, 3.0)','1e+15\t0.1\t100\t0.33333333333333\t9.007199254741e+15\t-0.5\t3');
t('tostring','print(tostring(nil),tostring(true),tonumber("0x10"),tonumber("  12  "),tonumber("abc"),tonumber("ff",16))','nil\ttrue\t16\t12\tnil\t255');
t('multiassign','local a,b=1,2 a,b=b,a print(a,b) local t={} t.x,t.y=1 print(t.x,t.y)','2\t1\n1\tnil');
t('syntaxerr','local x = ','ERR:t:1: Unexpected token \'<eof>\'');
t('method-str','local s="abc" print(s:len(), s:sub(2), s:rep(2,"-"), s:byte(1))','3\tbc\tabc-abc\t97');
t('goto-like-repeat','local i=0 repeat local j=i i+=1 until j>=2 print(i)','3');
t('nested-pcall-yield','local ok=pcall(function() task.wait(0.2) print("in") end) print(ok)','in\ntrue');
t('table-freeze','local t=table.freeze({1}) print(pcall(function() t[2]=1 end))','false\tt:1: Attempt to modify a readonly table');
console.log(`luau tests: ${pass} ok, ${fail} failed`); process.exit(fail?1:0);
