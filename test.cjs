'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),cp=require('node:child_process'),
  {join}=require('node:path'),crypto=require('node:crypto'),M=1048576;
const {run,defaults}=require('./mc0de-port-watch.cjs');
const write=fs.writeFileSync,read=fs.readFileSync,mkdir=p=>fs.mkdirSync(p,{recursive:true});
function fixture(t,files={}){
  const b=fs.mkdtempSync(join(require('node:os').tmpdir(),'qa-')),s=join(b,'left'),d=join(b,'right'),out=join(b,'report');
  t.after(()=>fs.rmSync(b,{recursive:true,force:true}));
  mkdir(s);mkdir(d);
  for(const [k,v] of Object.entries(files))write(join(s,k),v);
  return {b,s,d,out};
}
async function go(code,args,h={}){
  const x=await run([...args,'--json'],h);
  a.equal(x.code,code,x.text);a.ok(!x.text.includes('\x1b'));
  const r=JSON.parse(x.text);a.equal(r.product,'mc0de-port-watch');a.equal(r.version,'1.0.0');
  a.equal(r.counts.findings,r.findings.length);a.ok(!/healthy|score/i.test(x.text));
  if(!code)a.equal(r.complete,true);
  if(code===2)a.ok(!r.complete||r.findings.length);
  return r;
}
test('Packaging | metadata, loopback imports, shebang, MIT and exact npm file list',()=>{
  const pkg=require('./package.json'),src=read(join(__dirname,pkg.main),'utf8');
  a.equal(pkg.name,'mc0de-port-watch');a.equal(pkg.version,'1.0.0');a.equal(pkg.main,pkg.name+'.cjs');
  a.equal(pkg.bin[pkg.name],'./'+pkg.main);a.equal(pkg.type,'commonjs');a.equal(pkg.license,'MIT');
  a.equal(pkg.author,'mC0de');a.equal(pkg.homepage,'https://mc0de.com/');a.equal(pkg.engines.node,'>=18');
  a.deepEqual(pkg.dependencies||{},{});a.equal(pkg.scripts.test,'node --test test.cjs');
  a.match(read(join(__dirname,'LICENSE.txt'),'utf8'),/MIT License/i);
  a.ok(src.startsWith('#!/usr/bin/env node'));a.doesNotMatch(src,/net-safety|node:(http|dns|tls|child_process)|fetch\(|unlinkSync|truncateSync/);
  const npm=process.env.npm_execpath?[process.execPath,process.env.npm_execpath]:['npm'];
  const pack=JSON.parse(cp.execFileSync(npm[0],[...npm.slice(1),'pack','--dry-run','--offline','--json'],{cwd:__dirname}))[0];
  a.deepEqual(pack.files.map(f=>f.path).sort(),['LICENSE.txt','README.md',pkg.main,'package.json']);
});
test('2 CLI | help, version, invalid flags, missing values and arguments',async()=>{
  for(const [flag,expected] of [['--help',/--json/],['--version',/^1\.0\.0$/]]){
    const x=await run([flag]);a.equal(x.code,0);a.match(x.text,expected);
  }
  for(const args of [['--overwrite'],['--unknown'],['--output'],['--json','--json']])
    a.equal((await run(args)).code,1);
});
test('2 CLI | direct quiet JSON, private marker fragments, no implicit file, exclusive matching export',async t=>{
  const local=await listen(t,'127.0.0.1');
  const marker='QA-MARKER-7f3k9x2p',f=fixture(t),args=['--ports',String(local.address().port)],out=join(f.b,marker);
  const old=fs.readdirSync(f.b);
  function cli(code,...v){
    const x=cp.spawnSync(process.execPath,[join(__dirname,'mc0de-port-watch.cjs'),...args,...v],{encoding:'utf8'});
    a.equal(x.status,code,x.stdout);a.ok(x.stdout.trim());
    for(const s of [x.stdout,x.stderr,...(fs.existsSync(out)?[read(out,'utf8')]:[])]){
      a.ok(!s.includes(f.b));for(let i=0;i<=marker.length-8;i++)a.ok(!s.includes(marker.slice(i,i+8)));
    }
    return x.stdout;
  }
  cli(0,'--quiet');a.deepEqual(fs.readdirSync(f.b),old);
  const x=JSON.parse(cli(0,'--json','--quiet','--output',out));
  a.deepEqual(JSON.parse(read(out)),x);
  const orig=read(out);cli(1,'--output',out);a.deepEqual(read(out),orig);
});
test('2 CLI | failed export closes descriptor, arbitrary exception hidden',async t=>{
  const f=fixture(t),args=['--ports',String((await listen(t,'127.0.0.1')).address().port)];let fd;
  try{
    fs.writeFileSync=x=>{fd=x;throw Error('PRIVATE_MARKER');};
    const r=await go(1,[...args,'--output',f.out]);a.ok(!JSON.stringify(r).includes('PRIVATE_MARKER'));
  }finally{fs.writeFileSync=write;}
  a.throws(()=>fs.fstatSync(fd),{code:'EBADF'});
});
test('2 CLI | existing symlink report and target preserved',async t=>{
  const f=fixture(t),target=join(f.b,'target');write(target,'unchanged');
  try{fs.symlinkSync(target,f.out);}catch(e){if(e.code==='EPERM')return t.skip('Symlink unavailable');throw e;}
  await go(1,['--ports',String((await listen(t,'127.0.0.1')).address().port),'--output',f.out]);a.equal(read(target,'utf8'),'unchanged');a.ok(fs.lstatSync(f.out).isSymbolicLink());
});

const net=require('node:net'),{EventEmitter}=require('node:events');
async function listen(t,host){
  const srv=net.createServer(s=>s.on('error',()=>{}));
  await new Promise((resolve,reject)=>{srv.once('error',reject);srv.listen(0,host,resolve);});
  t.after(()=>{if(srv.listening)srv.close();});
  return srv;
}
for(const family of ['ipv4','ipv6'])test('1 '+family+' literal loopback open, zero payload, then real refusal',async t=>{
  let server;
  try{server=await listen(t,family==='ipv4'?'127.0.0.1':'::1');}
  catch(e){if(family==='ipv6'&&['EADDRNOTAVAIL','EAFNOSUPPORT','EACCES'].includes(e.code))return t.skip('IPv6 unavailable');throw e;}
  const port=server.address().port,args=['--family',family,'--ports',String(port)];
  let bytes=0;
  const done=new Promise(resolve=>server.once('connection',s=>{
    s.on('data',b=>bytes+=b.length);s.on('close',resolve);
  }));
  const x=await go(0,args);a.equal(x.counts.open,1);a.deepEqual(x.findings,[{id:1,ruleId:'PW-001',informational:true}]);
  await done;a.equal(bytes,0);await new Promise(resolve=>server.close(resolve));
  const y=await go(0,args);a.equal(y.counts.closed,1);a.deepEqual(y.findings,[]);
});
function fake(statuses,delay=0){
  let time=0,active=0;const seen=[];
  return {seen,now:()=>time,active:()=>active,connect(opts){
    a.equal(active++,0);const socket=new EventEmitter(),status=statuses[seen.length]||'ECONNREFUSED';seen.push(opts);
    socket.destroy=()=>{active--;};
    if(status!=='timeout')queueMicrotask(()=>{
      time+=delay;
      if(status==='open')socket.emit('connect');else socket.emit('error',{code:status});
    });
    return socket;
  }};
}
test('1 Defaults, deduplication, sorting, PW-001, IPv6 literal and sequential destruction',async()=>{
  a.deepEqual(defaults,{family:'ipv4',ports:'80,443,3000,8080',timeout:500,overall:60000});
  const h=fake(['open']);const x=await go(0,[],h);
  a.deepEqual(h.seen.map(x=>x.port),[80,443,3000,8080]);a.ok(h.seen.every(x=>x.host==='127.0.0.1'));
  a.deepEqual(x.counts,{open:1,closed:3,unknown:0,unchecked:0,findings:1});a.equal(h.active(),0);
  const v=fake([]);await go(0,['--ports','65535,1-3,1,2','--family','ipv6','--timeout','2000'],v);
  a.deepEqual(v.seen.map(x=>x.port),[1,2,3,65535]);a.ok(v.seen.every(x=>x.host==='::1'&&x.family===6));
  a.equal((await go(0,['--ports','1-256'],fake([]))).results.length,256);
});
test('1 Invalid flags, external targets, malformed ports and 257 entries make zero connections',async()=>{
  const h=fake([]);
  for(const args of [['--host','example.com'],['--host','192.168.1.1'],['--target','8.8.8.8'],['example.com'],['--family','other'],
    ...['0','65536','1-257','2-1','-1','5-','1,','a','1.5','1--2','192.168.1.1'].map(s=>['--ports',s]),
    ...['49','2001','50.5','x'].map(v=>['--timeout',v])])await go(1,args,h);
  a.equal(h.seen.length,0);
});
test('1 Timeout, permission, address and other errors unknown with no leaked sockets',async()=>{
  const h=fake(['timeout','EACCES','EADDRNOTAVAIL','ECONNRESET']);
  const x=await go(2,['--ports','1-4','--timeout','50'],h);a.equal(x.counts.unknown,4);a.equal(x.complete,false);a.equal(h.active(),0);
});
test('1 Shared elapsed deadline reports unchecked separately from unknown and closed',async()=>{
  const h=fake(['ETIMEDOUT','ETIMEDOUT','ETIMEDOUT'],500);h.overall=900;
  const x=await go(2,['--ports','1-3'],h);
  a.equal(x.complete,false);a.deepEqual(x.results.map(v=>v.status),['unknown','unknown','unchecked']);
  a.equal(x.counts.closed,0);a.equal(x.counts.unchecked,1);a.equal(h.seen.length,2);a.equal(h.active(),0);
});
