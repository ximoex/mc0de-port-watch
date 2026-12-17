#!/usr/bin/env node
'use strict';
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const {performance}=require('node:perf_hooks');
const product='mc0de-port-watch', version='1.0.0', MiB=1048576;
const help=product+' [--family ipv4|ipv6] [--ports LIST] [--timeout MS] [--json] [--quiet] [--output PATH]\n--help | --version\nCheck local TCP listeners on the loopback interface only.';
function requireOK(value){if(!value)throw new Error('Invalid input');}
function parse(args){
  const o={inputs:[]}, seen=new Set();
  for(let i=0;i<args.length;i++){
    const k=args[i];
    if(!k.startsWith('-')){requireOK(k);o.inputs.push(k);continue;}
    requireOK(k.startsWith('--')&&!seen.has(k));seen.add(k);
    const name=k.slice(2);
    if(('json quiet ').trim().split(' ').includes(name))o[name]=true;
    else{
      requireOK(('output family ports timeout').trim().split(' ').includes(name));
      const v=args[++i];requireOK(v&&!v.startsWith('-'));o[name]=v;
    }
  }
  return o;
}
function integer(v,min,max){
  requireOK(/^\d+$/.test(v)&&Number(v)>=min&&Number(v)<=max);
  return Number(v);
}
function fresh(file){
  const f=path.resolve(file);
  requireOK(!fs.lstatSync(f,{throwIfNoEntry:false}) && fs.lstatSync(path.dirname(f)).isDirectory());
  if(process.platform==='win32')requireOK(!path.basename(f).includes(':')&&!/[. ]$/.test(f));
  return path.join(fs.realpathSync.native(path.dirname(f)),path.basename(f));
}
function exportJSON(file,data){
  const fd=fs.openSync(file,'wx',0o600);
  try{fs.writeFileSync(fd,JSON.stringify(data)+'\n');}finally{fs.closeSync(fd);}
}
function finding(r,ruleId,id){r.findings.push({ruleId,id});}

const net=require('node:net');
const defaults={family:'ipv4',ports:'80,443,3000,8080',timeout:500,overall:60000};
function portList(input){
  const ports=new Set();
  for(const item of input.split(',')){
    const m=/^(\d+)(?:-(\d+))?$/.exec(item);requireOK(m);
    const lo=integer(m[1],1,65535),hi=integer(m[2]??m[1],lo,65535);
    requireOK(hi-lo<256);
    for(let port=lo;port<=hi;port++){ports.add(port);requireOK(ports.size<=256);}
  }
  return [...ports].sort((a,b)=>a-b);
}
function localCheck(ipv6,port,ms,h){
  return new Promise(resolve=>{
    let socket,timer,finished=false;
    function finish(status){
      if(finished)return;
      finished=true;clearTimeout(timer);
      socket?.destroy();resolve(status);
    }
    try{
      const host=ipv6?'::1':'127.0.0.1';
      socket=(h.connect||net.createConnection)({host,port,family:ipv6?6:4});
      socket.once('connect',()=>finish('open'));
      socket.once('error',e=>finish(e.code==='ECONNREFUSED'?'closed':'unknown'));
      socket.once('close',()=>finish('unknown'));
      timer=setTimeout(()=>finish('unknown'),Math.ceil(ms));
    }catch{finish('unknown');}
  });
}
async function execute(o,r,h){
  const family=o.family??defaults.family;
  requireOK(!o.inputs.length&&['ipv4','ipv6'].includes(family));
  const ports=portList(o.ports??defaults.ports),timeout=integer(o.timeout??defaults.timeout,50,2000);
  const now=h.now||(()=>performance.now()),end=now()+(h.overall??defaults.overall);
  Object.assign(r.counts,{open:0,closed:0,unknown:0,unchecked:0});
  for(const [i,port] of ports.entries()){
    const left=end-now();
    let status='unchecked';
    if(left>0){
      status=await localCheck(family==='ipv6',port,Math.min(timeout,left),h);
      if(now()>=end)status='unknown';
    }
    if(status==='open')r.findings.push({ruleId:'PW-001',id:i+1,informational:true});
    if(status==='unchecked'||status==='unknown')r.complete=false;
    r.counts[status]++;
    r.results.push({id:i+1,port,family,status});
  }
}

async function run(args,h={}){
  if(args.length===1&&['--version','--help'].includes(args[0]))
    return {code:0,text:args[0]==='--version'?version:help};
  const r={product,version,complete:true,findings:[],counts:{},results:[]};
  let code=1,error='Check arguments and input. See --help.';
  try{
    const o=parse(args);
    if(o.output){error='Choose a new output file in an existing directory.';o.output=fresh(o.output);}
    error='Check input, options and permissions. See --help.';
    await execute(o,r,h);
    r.counts.findings=r.findings.length;
    if(o.output){
      error='Could not create output. Check the destination.';
      exportJSON(o.output,r);
    }
    code=(!r.complete||r.findings.some(f=>!f.informational))?2:0;
  }catch{
    r.complete=false;r.error=error;r.counts.findings=r.findings.length;
  }
  const lines=[product+' '+version, r.error||(r.complete?'Complete':'Incomplete'),
    ...Object.entries(r.counts).map(([k,v])=>k+' '+v),
    ...r.findings.map(x=>x.ruleId+' | informational | ID '+x.id),
    ...r.results.map(x=>JSON.stringify(x))];
  return {code,text:args.includes('--json')?JSON.stringify(r):lines.join('\n')};
}
module.exports={run,defaults};
if(require.main===module)run(process.argv.slice(2)).then(({code,text})=>{
  process.exitCode=code;console.log(text);
}).catch(()=>{process.exitCode=1;console.error('Operation failed.');});
