// Minimal Chrome DevTools Protocol driver (no npm deps; uses Node >=22 global WebSocket)
// Usage: see tools/verify.mjs  — dev-only helper, not shipped with the game.
import fs from 'node:fs';
import path from 'node:path';

export const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));

export async function connect(port=9222){
  let list=null;
  for(let i=0;i<80;i++){
    try{ const r=await fetch(`http://127.0.0.1:${port}/json/list`); list=await r.json(); if(list&&list.length) break; }catch(e){}
    await sleep(250);
  }
  if(!list) throw new Error('no CDP targets on '+port);
  const t=list.find(t=>t.type==='page');
  if(!t) throw new Error('no page target: '+JSON.stringify(list.map(x=>x.type+':'+x.url)));
  const ws=new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((res,rej)=>{ ws.onopen=res; ws.onerror=()=>rej(new Error('ws connect failed')); });
  let id=0; const pending=new Map(); const handlers=[]; const events=[];
  ws.onmessage=(m)=>{
    const msg=JSON.parse(m.data);
    if(msg.id){ const p=pending.get(msg.id); if(p){ pending.delete(msg.id); msg.error?p.rej(new Error(JSON.stringify(msg.error))):p.res(msg.result); } }
    else { events.push(msg); for(const h of handlers) h(msg); }
  };
  const send=(method,params={})=>new Promise((res,rej)=>{ const i=++id; pending.set(i,{res,rej}); ws.send(JSON.stringify({id:i,method,params})); });
  const api={
    send, events, url:t.url,
    on:(fn)=>{handlers.push(fn); return ()=>{const i=handlers.indexOf(fn); if(i>=0)handlers.splice(i,1);};},
    async eval(expression, awaitPromise=true){
      const r=await send('Runtime.evaluate',{expression,awaitPromise,returnByValue:true,userGesture:true});
      if(r.exceptionDetails) throw new Error('eval: '+(r.exceptionDetails.exception?.description||r.exceptionDetails.text));
      return r.result.value;
    },
    async go(url){
      try{ await send('Network.enable'); await send('Network.setCacheDisabled',{cacheDisabled:true}); }catch(e){}
      const u=url+(url.includes('?')?'&':'?')+'__cb='+Date.now();
      await send('Page.navigate',{url:u});
      return u;
    },
    async shot(file){
      const r=await send('Page.captureScreenshot',{format:'png'});
      fs.mkdirSync(path.dirname(file),{recursive:true});
      fs.writeFileSync(file, Buffer.from(r.data,'base64'));
      return file;
    },
    async mouse(type,x,y,extra={}){
      const p={type,x,y,...extra};
      if(p.button===undefined) p.button = type==='mouseMoved'?'none':'left';
      if(p.buttons===undefined) p.buttons = type==='mousePressed'?1:type==='mouseReleased'?0:(extra.down?1:0);
      if(p.clickCount===undefined) p.clickCount = (type==='mousePressed'||type==='mouseReleased')?1:0;
      return send('Input.dispatchMouseEvent',p);
    },
    async move(x,y){ return api.mouse('mouseMoved',x,y,{button:'none',buttons:0}); },
    async down(x,y,button='left'){ return api.mouse('mousePressed',x,y,{button,clickCount:1,buttons:button==='left'?1:2}); },
    async up(x,y,button='left'){ return api.mouse('mouseReleased',x,y,{button,clickCount:1,buttons:0}); },
    async click(x,y,button='left'){ await api.move(x,y); await api.down(x,y,button); await api.up(x,y,button); },
    async drag(x0,y0,x1,y1,steps=8,button='left'){
      await api.move(x0,y0); await api.down(x0,y0,button);
      for(let i=1;i<=steps;i++){ await api.move(x0+(x1-x0)*i/steps, y0+(y1-y0)*i/steps); await sleep(16); }
      await api.up(x1,y1,button);
    },
    async key(code,key,vk=0){
      const base={code,key,windowsVirtualKeyCode:vk,nativeVirtualKeyCode:vk};
      await send('Input.dispatchKeyEvent',{type:'rawKeyDown',...base});
      await send('Input.dispatchKeyEvent',{type:'keyUp',...base});
    },
    async type(text){
      for(const ch of text) await send('Input.dispatchKeyEvent',{type:'char',text:ch});
    },
    async waitFor(expr, timeout=15000, poll=200){
      const t0=Date.now();
      while(Date.now()-t0<timeout){
        let v=null; try{ v=await api.eval(expr); }catch(e){}
        if(v) return v;
        await sleep(poll);
      }
      return null;
    },
    close(){ ws.close(); }
  };
  return api;
}
