import { boot, pose, shot, ev, c } from './vis.mjs';
await boot('sunny-hills');
await ev('SC.G.player.inv[SC.G.player.hotbar]={id:"granite",count:64};SC.G.camMode=1;');
await pose({x:7.5,y:60.2,z:17.5,yaw:0.8,pitch:-0.15,time:0.40,hud:false});
await shot('third_person');
await ev('SC.G.camMode=0;');
await pose({pitch:-0.15});
await shot('first_person');
c.close(); process.exit(0);
