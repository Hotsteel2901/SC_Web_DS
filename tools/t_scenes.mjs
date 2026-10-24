import { boot, pose, shot, ev, c } from './vis.mjs';
import { sleep } from './cdp.mjs';
await boot('sunny-hills');
// clean saved worlds so the menu is tidy for shots
await ev('(()=>{for(let i=localStorage.length-1;i>=0;i--){const k=localStorage.key(i); if(k&&k.indexOf("sc_save_")===0) localStorage.removeItem(k);} })()');
await ev('SC.G.player.inv[SC.G.player.hotbar]={id:"diamond_pickaxe",count:1,dur:1200};');
await pose({x:7.5,y:60.2,z:17.5,yaw:0.85,pitch:-0.16,time:0.40,hud:true});
await shot('r6_scene');
// swing pose to show the hand animation
await ev('SC.G.player.swing=0.45'); await sleep(120);
await shot('r6_swing');
const w=await ev('(()=>{const G=SC.G,p=G.player,world=G.world,W=SC.B.byEn.water.id; let best=null; for(let dz=-48;dz<=48;dz+=2)for(let dx=-48;dx<=48;dx+=2){ const x=Math.floor(p.x)+dx,z=Math.floor(p.z)+dz; const y=world.highestAt(x,z,true); if(y>0&&world.getBlock(x,y,z)===W){ const d=Math.hypot(dx,dz); if(!best||d<best.d) best={x,y,z,d}; } } return best;})()');
if(w){ const sx=w.x+6, sz=w.z+6;
  await pose({x:sx,y:w.y+2.4,z:sz,yaw:Math.atan2(-(w.x-sx),-(w.z-sz)),pitch:-0.28,time:0.44,hud:true});
  await shot('r6_water');
}
console.log('done');
c.close(); process.exit(0);
