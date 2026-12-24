/* eslint-disable */
// Diagnostic provisoire, retiré avant la fusion
// node froid.mjs <node> <port> <secondes> [options de node…] : un serveur neuf à chaque fois, les mêmes tours que smoke.mjs, dans le même ordre
import {spawn} from 'node:child_process';import fs from 'node:fs';import {createRequire} from 'node:module';
const GAME=process.env.GAME;const [bin,port,sec,...opt]=process.argv.slice(2),D='/tmp/froid-'+port,B=`http://127.0.0.1:${port}/api/`,Sim=createRequire(import.meta.url)(GAME+'/public/sim.js');
const turn=a=>a-Math.round(a/(2*Math.PI))*2*Math.PI,toward=(T,c,a)=>{const i=(c.idx+Math.round(a))%T.N;return Math.atan2(T.Y[i]-c.y,T.X[i]-c.x)},cruise=v=>(T,c)=>[turn(toward(T,c,6+c.vf*.35)-c.h)*2,c.vf>v?0:1,0];
const slide=()=>{let s=1;return(T,c)=>{let b=0;for(let d=5;d<30;d+=5)b+=T.K[(c.idx+d)%T.N];if(Math.abs(b)>.03)s=Math.sign(b);const l=s*.42+(c.vf>5?Math.atan2(c.vl,c.vf):0),a=turn(toward(T,c,14+c.vf*.4)-Math.atan2(c.vy,c.vx));let p=1;for(let d=0;d<130;d+=2)if(c.vf**2>40/Math.max(Math.abs(T.K[(c.idx+d)%T.N]),.002)+33*d)p=-1;return[a*4.8+l*1.8,p,c.vf>12&&l*s>.5?1:0]}};
function drive(id,p,s=0){const T=Sim.makeTrack(id),c=Sim.lancer(Sim.newCar(T),s),k=[];while(!c.done&&c.t<T.max){const[w,g,b]=p(T,c),st=Math.round(Math.max(-1,Math.min(1,w))*16)|0,n=k.length;if(n&&k[n-3]===st&&k[n-2]===g*16&&k[n-1]===b)k[n-4]++;else k.push(1,st,g*16,b);Sim.step(T,c,st/16,g,true,b)}return{track:id,rules:2,t:c.time,r:k}}
const api=async(p,b)=>{const r=await fetch(B+p,b&&{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(b)});return[r.status,await r.json()]};
const L=drive('stade',cruise(24)),S=drive('prix',cruise(20)),G=drive('derive',slide()),Q=drive('stade',cruise(24),2);let n=0,ko=0;const fin=Date.now()+sec*1000;
while(Date.now()<fin){fs.rmSync(D,{recursive:true,force:true});const s=spawn(bin,[...opt,GAME+'/server.js'],{env:{...process.env,DATA:D,PORT:port,HOST:'127.0.0.1',TRUST_PROXY:'1'},stdio:['ignore','pipe','inherit']});
let J='';s.stdout.on('data',x=>J+=x);
for(let i=0;i<200;i++){try{await api('info');break}catch{await new Promise(r=>setTimeout(r,20))}}
for(const id of[...Object.keys(Sim.TRACKS),'r1','n1','c1','b1'])await api('board?track='+id);
const a=(await api('join',{name:'Un'}))[1],b=(await api('join',{name:'Deux'}))[1],A={who:a.id,code:a.code},Z={who:b.id,code:b.code};
const seq=[[{...L,...A,t:L.t-5},422],[{...L,...A},200],[{...S,...A},200],[{...G,...A,t:Sim.cleDe(Sim.ptsDe(G.t)*3)},422],[{...G,...A},200],[{...Q,...Z},422],[{...Q,...Z,d:2},200]];
for(let i=0;i<seq.length;i++){const r=await api('time',seq[i][0]);if(r[0]!==seq[i][1]){ko++;console.log(port,'essai',n,'tour',i,JSON.stringify(r),J.split('\n').slice(-3).join(' ## '))}}n++;s.kill('SIGKILL');await new Promise(r=>s.once('exit',r))}
console.log(port,opt.join(' '),n,'serveurs neufs,',ko,'refus');process.exit()
