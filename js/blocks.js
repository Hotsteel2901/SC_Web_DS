(function(){
'use strict';
const SC = window.SC;
const B = SC.B = {};

B.AIR = 0;

const defs = [];
function blk(en, cn, tex, o){
  o = o || {};
  const d = {
    id: defs.length, en, cn,
    tex: typeof tex === 'string' ? {all:tex} : tex,
    hard: o.hard===undefined ? 1 : o.hard,
    tool: o.tool || null,
    tier: o.tier || 0,
    solid: o.solid===undefined ? true : o.solid,
    opaque: o.opaque===undefined ? true : o.opaque,
    light: o.light || 0,
    model: o.model || 'cube',
    liquid: !!o.liquid,
    plant: !!o.plant,
    falling: !!o.falling,
    directional: !!o.directional,
    climbable: !!o.climbable,
    slippery: !!o.slippery,
    tint: o.tint || null,
    drop: o.drop === undefined ? null : o.drop,
    fuel: o.fuel || 0,
    desc: o.desc || '',
    cat: o.cat || 'building'
  };
  defs.push(d);
  return d.id;
}

blk('air','空气',{}, {solid:false, opaque:false, model:'none'});
blk('granite','花岗岩','granite',{hard:5,tool:'pickaxe',tier:1,drop:'cobblestone',desc:'地下最常见的岩石，开采获得圆石，可烧炼回花岗岩。'});
blk('grass','草方块',{top:'grass_top',bottom:'dirt',side:'grass_side'},{hard:0.8,tool:'shovel',drop:'dirt',desc:'长着草的泥土，用铲子挖更快，右键可用铲子开垦成耕地。'});
blk('dirt','泥土','dirt',{hard:0.7,tool:'shovel',desc:'随处可见的泥土，用铲子右键可开垦成耕地。'});
blk('bedrock','基岩','bedrock',{hard:1e9,drop:'bedrock',solid:true,desc:'世界最底层的坚硬岩石，无法破坏。'});
blk('basalt','玄武岩','basalt',{hard:5.5,tool:'pickaxe',tier:1,desc:'深色的火山岩，常见于地下深处。'});
blk('cobblestone','圆石','cobblestone',{hard:5,tool:'pickaxe',tier:1,desc:'开采花岗岩获得的碎石块，坚固耐用。'});
blk('planks','木板','planks',{hard:2.5,tool:'axe',fuel:15,desc:'由原木加工而成的建材与燃料。'});
blk('oak_log','橡木',{top:'oak_log_top',bottom:'oak_log_top',side:'oak_log_side'},{hard:3,tool:'axe',fuel:15,desc:'橡树的树干，可以做成木板。'});
blk('birch_log','白桦木',{top:'birch_log_top',bottom:'birch_log_top',side:'birch_log_side'},{hard:3,tool:'axe',fuel:15,desc:'白桦树的树干。'});
blk('spruce_log','云杉木',{top:'spruce_log_top',bottom:'spruce_log_top',side:'spruce_log_side'},{hard:3,tool:'axe',fuel:15,desc:'云杉树的树干，带有深色树皮。'});
blk('poplar_log','杨木',{top:'poplar_log_top',bottom:'poplar_log_top',side:'poplar_log_side'},{hard:3,tool:'axe',fuel:15,desc:'杨树的树干，颜色偏浅。'});
blk('oak_leaves','橡树叶','oak_leaves',{hard:0.25,tool:'machete',opaque:false,drop:'none',desc:'茂密的树叶，偶尔掉落木棍或树苗。'});
blk('birch_leaves','白桦叶','birch_leaves',{hard:0.25,tool:'machete',opaque:false,drop:'none',desc:'白桦树叶，偶尔掉落木棍或树苗。'});
blk('spruce_leaves','云杉叶','spruce_leaves',{hard:0.25,tool:'machete',opaque:false,drop:'none',desc:'云杉针叶，偶尔掉落木棍或树苗。'});
blk('poplar_leaves','杨树叶','poplar_leaves',{hard:0.25,tool:'machete',opaque:false,drop:'none',desc:'杨树叶，偶尔掉落木棍或树苗。'});
blk('water','水','water',{hard:1e9,solid:false,opaque:false,liquid:true,model:'liquid',drop:'none',desc:'清凉的水，游泳会消耗体力，深水注意窒息。'});
blk('magma','岩浆','magma',{hard:1e9,solid:false,opaque:true,liquid:true,light:13,model:'liquid',drop:'none',desc:'炽热的岩浆，接触会造成严重烫伤，可用铁桶舀取。'});
blk('sand','沙子','sand',{hard:0.7,tool:'shovel',falling:true,desc:'沙漠与海滩上的沙子，悬空时会受重力下落。'});
blk('sandstone','砂岩',{top:'sandstone_top',bottom:'sandstone_top',side:'sandstone_side'},{hard:4,tool:'pickaxe',tier:1,desc:'压实的沙子，是优质建材。'});
blk('gravel','砂砾','gravel',{hard:0.8,tool:'shovel',falling:true,desc:'松散的碎石，悬空时会下落。'});
blk('clay','黏土','clay',{hard:0.8,tool:'shovel',desc:'遇水潮湿的黏土，可以烧制砖块。'});
blk('glass','玻璃','glass',{hard:0.5,opaque:false,drop:'none',desc:'透明的玻璃，由沙子烧制而成。'});
blk('framed_glass','框格玻璃','framed_glass',{hard:0.6,opaque:false,drop:'none',desc:'带木框的玻璃窗。'});
blk('ice','冰','ice',{hard:0.6,tool:'pickaxe',opaque:false,slippery:true,drop:'none',desc:'冰冷的冻结水面，走在上面会明显打滑。'});
blk('snow','雪','snow',{hard:0.2,tool:'shovel',solid:true,opaque:false,model:'layer',drop:'none',desc:'薄薄的积雪。'});
blk('snow_block','雪块','snow_block',{hard:0.5,tool:'shovel',drop:'snow_block',desc:'压实的雪块。'});
blk('cactus','仙人掌',{top:'cactus_top',bottom:'cactus_top',side:'cactus_side'},{hard:0.5,plant:true,opaque:false,solid:true,model:'cactus',desc:'沙漠中的带刺植物，紧贴侧面也会被扎伤。'});
blk('pumpkin','南瓜',{top:'pumpkin_top',bottom:'pumpkin_top',side:'pumpkin_side'},{hard:0.8,tool:'axe',drop:'pumpkin',desc:'美味的南瓜，可以生吃或烹饪，也是优质食物来源。'});
blk('wicker_lamp','柳条灯','wicker_lamp',{hard:0.8,light:14,desc:'编织的灯具，发出温暖的光，拿在手上也能照亮四周。'});
blk('campfire','营火',{all:'campfire_log'},{hard:1.2,tool:'axe',light:14,model:'campfire',opaque:false,solid:true,desc:'燃烧的营火，可照明、强劲取暖烘干衣物、驱赶野狼并烹饪食物。'});
blk('chest','箱子',{top:'chest_top',bottom:'chest_side',side:'chest_side',front:'chest_front'},{hard:2.5,tool:'axe',model:'chest',directional:true,opaque:false,desc:'用来存放物品的箱子，提供 30 格存储空间。'});
blk('furnace','熔炉',{top:'furnace_top',bottom:'furnace_side',side:'furnace_side',front:'furnace_front'},{hard:5,tool:'pickaxe',tier:1,model:'furnace',directional:true,desc:'烧炼矿石与烹饪食物的熔炉，燃烧时会发光取暖。'});
blk('workbench','工作台',{top:'workbench_top',bottom:'workbench_side',side:'workbench_side',front:'workbench_front'},{hard:2.5,tool:'axe',model:'workbench',directional:true,desc:'提供 3×3 合成空间的工作台。'});
blk('tall_grass','高草','tall_grass',{hard:0.1,plant:true,solid:false,opaque:false,model:'cross',drop:'none',desc:'野生的高草，破坏时有几率掉落黑麦种子或棉花。'});
blk('flower_white','白花','flower_white',{hard:0.1,plant:true,solid:false,opaque:false,model:'cross',drop:'flower_white',desc:'白色野菊，可采集装饰。'});
blk('flower_red','红花','flower_red',{hard:0.1,plant:true,solid:false,opaque:false,model:'cross',drop:'flower_red',desc:'红色罂粟野花。'});
blk('flower_yellow','黄花','flower_yellow',{hard:0.1,plant:true,solid:false,opaque:false,model:'cross',drop:'flower_yellow',desc:'金黄色野花。'});
blk('rye','黑麦','rye',{hard:0.1,plant:true,solid:false,opaque:false,model:'cross',drop:'rye',desc:'成熟的庄稼，收割得到黑麦，可磨粉烤面包。'});
const RYE0_ID=blk('rye0','黑麦幼苗','rye0',{hard:0.1,plant:true,solid:false,opaque:false,model:'cross',drop:'rye',desc:'刚播种的黑麦幼苗。'});
blk('rye1','生长中的黑麦','rye1',{hard:0.1,plant:true,solid:false,opaque:false,model:'cross',drop:'rye',desc:'正在抽穗的黑麦，成熟后可以收割。'});
blk('soil','耕地','soil',{hard:0.7,tool:'shovel',drop:'dirt',desc:'开垦过的田地，可以种植黑麦，靠近水会变成湿耕地。'});
blk('moist_soil','湿耕地','moist_soil',{hard:0.7,tool:'shovel',drop:'dirt',desc:'湿润的耕地，庄稼长得更快。'});
blk('limestone','石灰岩','limestone',{hard:4,tool:'pickaxe',tier:1,desc:'浅色的沉积岩。'});
blk('marble','大理石','marble',{hard:4.5,tool:'pickaxe',tier:1,desc:'美丽的白色石材。'});
blk('brick','砖块','brick',{hard:4,tool:'pickaxe',tier:1,desc:'黏土烧制的红砖。'});
blk('solid_coal','煤炭块','solid_coal',{hard:4,tool:'pickaxe',tier:1,fuel:800,desc:'压实的煤炭，非常耐烧。'});
blk('solid_iron','铁块','solid_iron',{hard:7,tool:'pickaxe',tier:2,desc:'铁锭铸成的方块。'});
blk('solid_copper','铜块','solid_copper',{hard:6,tool:'pickaxe',tier:1,desc:'铜锭铸成的方块。'});
blk('coal_ore','煤矿石','coal_ore',{hard:6,tool:'pickaxe',tier:1,drop:'coal',desc:'含有煤炭的矿石。'});
blk('copper_ore','铜矿石','copper_ore',{hard:6.5,tool:'pickaxe',tier:1,drop:'copper_ore',desc:'含有铜的矿石，可冶炼成铜锭。'});
blk('iron_ore','铁矿石','iron_ore',{hard:7.5,tool:'pickaxe',tier:2,drop:'iron_ore',desc:'含有铁的矿石，可冶炼成铁锭。'});
blk('sulfur_ore','硫磺矿石','sulfur_ore',{hard:6,tool:'pickaxe',tier:1,drop:'sulfur',desc:'散发气味的黄色矿石。'});
blk('saltpeter_ore','硝石矿石','saltpeter_ore',{hard:6,tool:'pickaxe',tier:1,drop:'saltpeter',desc:'白色的硝石矿石。'});
blk('germanium_ore','锗矿石','germanium_ore',{hard:8,tool:'pickaxe',tier:3,drop:'germanium_ore',desc:'稀有的半导体矿石，可冶炼出锗。'});
blk('diamond_ore','钻石矿石','diamond_ore',{hard:9,tool:'pickaxe',tier:4,drop:'diamond',desc:'极其稀有的宝石矿石，需要铁镐以上才能开采。'});
blk('cobblestone_stairs','圆石楼梯','cobblestone',{hard:5,tool:'pickaxe',tier:1,model:'stairs',directional:true,opaque:false,solid:true,desc:'圆石做的楼梯，放置时朝向玩家方向。'});
blk('wooden_stairs','木楼梯','planks',{hard:2.5,tool:'axe',model:'stairs',directional:true,opaque:false,solid:true,fuel:15,desc:'木板做的楼梯，放置时朝向玩家方向。'});
blk('stone_stairs','石楼梯','granite',{hard:5,tool:'pickaxe',tier:1,model:'stairs',directional:true,opaque:false,solid:true,desc:'花岗岩做的楼梯，放置时朝向玩家方向。'});
blk('marble_stairs','大理石楼梯','marble',{hard:4.5,tool:'pickaxe',tier:1,model:'stairs',directional:true,opaque:false,solid:true,desc:'大理石做的楼梯，放置时朝向玩家方向。'});
blk('dirt_slab','泥土台阶','dirt',{hard:0.7,tool:'shovel',model:'slab',opaque:false,solid:true,desc:'半个方块的泥土台阶。'});
blk('cobblestone_slab','圆石台阶','cobblestone',{hard:5,tool:'pickaxe',tier:1,model:'slab',opaque:false,solid:true,desc:'圆石做的台阶。'});
blk('marble_slab','大理石台阶','marble',{hard:4.5,tool:'pickaxe',tier:1,model:'slab',opaque:false,solid:true,desc:'大理石做的台阶。'});
blk('wooden_slab','木台阶','planks',{hard:2.5,tool:'axe',model:'slab',opaque:false,solid:true,fuel:15,desc:'木板做的台阶。'});
blk('torch','火把','torch',{hard:0.1,light:14,model:'torch',solid:false,opaque:false,plant:true,desc:'照亮黑夜的火把，可插地或贴墙，拿在手上也能实时照明。'});
blk('sapling','树苗','sapling',{hard:0.1,plant:true,solid:false,opaque:false,model:'cross',drop:'sapling',desc:'种在泥土或草方块上，随时间成长为参天大树。'});

/* --- Authentic Survivalcraft 2 functional & building blocks --- */
blk('wood_door','木门','wood_door',{hard:2.5,tool:'axe',model:'door',directional:true,opaque:false,solid:true,fuel:15,desc:'可右键开关的木门，建造庇护所抵御夜兽的关键。'});
blk('iron_door','铁门','iron_door',{hard:6.5,tool:'pickaxe',tier:2,model:'door',directional:true,opaque:false,solid:true,desc:'坚固的铁门，右键开关。'});
blk('trapdoor','活板门','trapdoor',{hard:2.5,tool:'axe',model:'trapdoor',directional:true,opaque:false,solid:true,fuel:12,desc:'可右键翻开的木活板门，适合矿井与屋顶入口。'});
blk('wood_fence','木栅栏','planks',{hard:2.2,tool:'axe',model:'fence',opaque:false,solid:true,fuel:10,desc:'自动连接的木栅栏，可有效阻挡野兽越过。'});
blk('ladder','梯子','ladder',{hard:1.2,tool:'axe',model:'ladder',directional:true,climbable:true,opaque:false,solid:false,fuel:8,desc:'贴墙放置的木梯，贴近按前进/跳跃即可垂直攀爬。'});
blk('keg','小火药桶',{top:'keg_top',bottom:'keg_top',side:'keg_side'},{hard:1.0,tool:'axe',model:'keg',opaque:false,solid:true,desc:'装满火药的木桶。空手右键或用火把点燃，数秒后猛烈爆炸！'});
blk('bed','干草棉铺',{top:'bed_top',bottom:'planks',side:'bed_side'},{hard:1.2,tool:'axe',model:'bed',opaque:false,solid:true,desc:'柔软温暖的床铺，右键可直接入睡并将此处设为重生点。'});
blk('tombstone','墓碑','tombstone',{hard:4.5,tool:'pickaxe',tier:1,model:'tombstone',directional:true,opaque:false,solid:true,desc:'荒野中偶尔出现的古老石碑，下方可能埋藏着前人的物资。'});
blk('cotton_plant','野生棉花','cotton_plant',{hard:0.15,plant:true,solid:false,opaque:false,model:'cross',drop:'cotton',desc:'野生棉花植株，采集棉花可纺线制作弓与温暖衣物。'});

B.defs = defs;
B.count = defs.length;
B.byEn = {};
for(const d of defs) B.byEn[d.en] = d;

B.texNames = [];
B.tile = {};
B.addTile = function(name){
  if(B.tile[name] === undefined){ B.tile[name] = B.texNames.length; B.texNames.push(name); }
  return B.tile[name];
};
B.faceTile = function(block, face){
  let c = block._ft;
  if(c) return c[face];
  c = block._ft = new Array(6);
  const t = block.tex;
  if(!t){ for(let f=0;f<6;f++) c[f]=B.addTile('missing'); return c[face]; }
  for(let f=0;f<6;f++){
    let name;
    if(t.all !== undefined) name = t.all;
    else if(f === 2 && t.top) name = t.top;
    else if(f === 3 && t.bottom) name = t.bottom;
    else if(f === 4 && t.front) name = t.front;
    else if(f === 5 && t.back) name = t.back;
    else name = (t.side || t.all || t.top || t.front);
    c[f] = B.addTile(name || 'missing');
  }
  return c[face];
};
const firstTiles = [
  'missing','granite','grass_top','grass_side','dirt','bedrock','basalt','cobblestone','planks',
  'oak_log_top','oak_log_side','birch_log_top','birch_log_side','spruce_log_top','spruce_log_side',
  'poplar_log_top','poplar_log_side','oak_leaves','birch_leaves','spruce_leaves','poplar_leaves',
  'water','magma','sand','sandstone_top','sandstone_side','gravel','clay','glass','framed_glass',
  'ice','snow','snow_block','cactus_top','cactus_side','pumpkin_top','pumpkin_side','wicker_lamp',
  'campfire_log','chest_top','chest_side','chest_front','furnace_top','furnace_side','furnace_front','furnace_front_lit',
  'rye0','rye1',
  'workbench_top','workbench_side','workbench_front','tall_grass','flower_white','flower_red','flower_yellow',
  'rye','soil','moist_soil','limestone','marble','brick','solid_coal','solid_iron','solid_copper',
  'coal_ore','copper_ore','iron_ore','sulfur_ore','saltpeter_ore','germanium_ore','diamond_ore','torch','sapling',
  'wood_door','iron_door','trapdoor','ladder','keg_top','keg_side','bed_top','bed_side','tombstone','cotton_plant',
  'crack0','crack1','crack2','crack3','crack4','crack5','crack6','crack7','white','shadow_blob'
];
for(const t of firstTiles) B.addTile(t);

const IT = B.items = {};
function item(id, o){
  o = o || {};
  IT[id] = Object.assign({id, cn:id, icon:id, stack:64, desc:'', cat:'material'}, o);
  return IT[id];
}
for(const d of defs){
  if(d.id === 0) continue;
  let icon = d.tex.all || d.tex.front || d.tex.top || d.tex.side || d.en;
  IT[d.en] = {id:d.en, cn:d.cn, icon, iconBlock:d, stack:64, place:d.id, desc:d.desc, cat:d.cat};
}
/* Pumpkin is also edible in SC2 */
if(IT.pumpkin){ IT.pumpkin.food = 4; }

B.tiers = {
  wood:{cn:'木',spd:2.6,dur:65,dmg:1.8},
  stone:{cn:'石',spd:4.2,dur:140,dmg:2.5},
  copper:{cn:'铜',spd:5.8,dur:240,dmg:3.2},
  iron:{cn:'铁',spd:8.4,dur:500,dmg:4.2},
  diamond:{cn:'钻石',spd:12.5,dur:1250,dmg:5.6}
};
function tool(tier, type, o){
  const T = B.tiers[tier];
  const id = tier + '_' + type;
  return item(id, Object.assign({
    cn: T.cn + ({pickaxe:'镐',axe:'斧',shovel:'铲',machete:'砍刀',spear:'长矛'}[type]),
    icon: 'tool_' + type + '_' + tier, stack:1,
    tool: type, tier: tier === 'wood' ? 1 : tier === 'stone' ? 2 : tier === 'copper' ? 3 : tier === 'iron' ? 4 : 5,
    speed: T.spd * (type === 'machete' ? 0.85 : 1),
    dmg: T.dmg * (type === 'machete' ? 1.75 : type === 'spear' ? 1.25 : type === 'axe' ? 1.35 : type === 'shovel' ? 0.9 : 1.05),
    throwDmg: type === 'spear' ? T.dmg * 2.15 : 0,
    dur: T.dur, reach: type === 'spear' ? 4.4 : 3.5,
    desc: T.cn + '制' + ({
      pickaxe:'镐。开采石质与矿石效率极高。',
      axe:'斧。伐木与破拆木制品利器。',
      shovel:'铲。挖掘泥土沙子更快，右键草地/泥土可开垦耕地。',
      machete:'砍刀。近战伤害高，对付野兽与植物最有效。',
      spear:'长矛。攻击距离远，右键可大力投掷猎杀远处的野兽！'
    }[type]),
    cat:'tool'
  }, o||{}));
}
tool('wood','pickaxe');tool('wood','axe');tool('wood','shovel');tool('wood','machete');tool('wood','spear');
tool('stone','pickaxe');tool('stone','axe');tool('stone','shovel');tool('stone','machete');tool('stone','spear');
tool('copper','pickaxe');tool('copper','axe');tool('copper','shovel');tool('copper','machete');tool('copper','spear');
tool('iron','pickaxe');tool('iron','axe');tool('iron','shovel');tool('iron','machete');tool('iron','spear');
tool('diamond','pickaxe');tool('diamond','axe');tool('diamond','shovel');tool('diamond','machete');tool('diamond','spear');

/* Ranged & Utility SC2 tools */
item('bow',{cn:'木弓',icon:'bow',stack:1,tool:'bow',tier:2,speed:1,dmg:1.2,dur:220,reach:3.5,cat:'tool',desc:'需要背包里有箭矢。右键射出高速箭矢，猎杀野兽的利器！'});
item('arrow',{cn:'箭矢',icon:'arrow',stack:40,cat:'tool',desc:'木弓的弹药，命中后可造成高额远程伤害。'});
item('bucket',{cn:'空铁桶',icon:'bucket',stack:4,tool:'bucket',cat:'tool',desc:'右键水或岩浆可以舀取液体。'});
item('water_bucket',{cn:'水桶',icon:'water_bucket',stack:1,tool:'bucket',cat:'tool',desc:'装满清水的铁桶，右键倒出水源，可灌溉农田或灭火。'});
item('magma_bucket',{cn:'岩浆桶',icon:'magma_bucket',stack:1,tool:'bucket',fuel:1000,cat:'tool',desc:'装满炽热岩浆的铁桶，可倒出岩浆或作为超强燃料。'});
item('compass',{cn:'指南针',icon:'compass',stack:1,cat:'tool',desc:'携带在快捷栏或手持时在屏幕顶部显示方位与出生点方向。'});

/* Materials */
item('stick',{cn:'木棍',icon:'stick',fuel:5,desc:'最基础的制作材料。'});
item('coal',{cn:'煤炭',icon:'coal',fuel:80,desc:'常用的燃料，可制作火把与火药。'});
item('copper_ingot',{cn:'铜锭',icon:'copper_ingot',desc:'冶炼铜矿石得到的金属锭。'});
item('iron_ingot',{cn:'铁锭',icon:'iron_ingot',desc:'冶炼铁矿石得到的坚固金属。'});
item('germanium',{cn:'锗',icon:'germanium',desc:'稀有金属，用于高级科技。'});
item('diamond',{cn:'钻石',icon:'diamond',desc:'闪亮的宝石，能制作顶级工具与护甲。'});
item('sulfur',{cn:'硫磺',icon:'sulfur',desc:'黄色的粉末，可与硝石、煤炭制作火药。'});
item('saltpeter',{cn:'硝石',icon:'saltpeter',desc:'制作火药的原料。'});
item('gunpowder',{cn:'火药',icon:'gunpowder',desc:'爆炸物的核心材料，可装填小火药桶。'});
item('leather',{cn:'皮革',icon:'leather',desc:'动物身上剥下的皮，可制作衣物与马鞍。'});
item('fur',{cn:'毛皮',icon:'fur',desc:'温暖的毛皮，抵御严寒。'});
item('feather',{cn:'羽毛',icon:'feather',desc:'轻飘飘的羽毛，用于制作箭矢。'});
item('cotton',{cn:'棉花',icon:'cotton',desc:'柔软的棉花，可纺成线或铺设床铺。'});
item('string',{cn:'棉线',icon:'string',desc:'由棉花纺成的结实细线，制作弓和衣物的材料。'});
item('rye',{cn:'黑麦种子',icon:'rye_item',place:RYE0_ID,desc:'可以种在耕地上的黑麦种子，成熟后收割，也可磨成面粉。'});
item('flour',{cn:'面粉',icon:'flour',desc:'黑麦磨出的面粉，揉成面团后烤制香喷喷的面包。'});
item('dough',{cn:'面团',icon:'dough',desc:'放入熔炉或营火即可烤成面包。'});
item('brick_item',{cn:'砖',icon:'brick_item',desc:'烧制黏土得到的砖，可砌成砖块。'});

/* Food */
item('raw_meat',{cn:'生肉',icon:'raw_meat',food:3,raw:true,cat:'food',desc:'生的兽肉，生吃有食物中毒风险，烤熟后更美味管饱。'});
item('cooked_meat',{cn:'烤肉',icon:'cooked_meat',food:8,heal:2.5,cat:'food',desc:'香喷喷的烤肉，恢复大量饥饿与生命。'});
item('raw_fish',{cn:'生鱼',icon:'raw_fish',food:2.5,raw:true,cat:'food',desc:'刚抓到的鲜鱼，烤熟后味道极佳。'});
item('cooked_fish',{cn:'烤鱼',icon:'cooked_fish',food:7,heal:2,cat:'food',desc:'烤得金黄的鱼肉，恢复饱食与生命。'});
item('egg',{cn:'鸟蛋',icon:'egg',food:2.5,cat:'food',desc:'鸟类掉落的蛋，可以直接食用。'});
item('bread',{cn:'面包',icon:'bread',food:6.5,heal:1.5,cat:'food',desc:'黑麦烤制的面包，耐储存的干粮。'});
item('pumpkin_soup',{cn:'南瓜羹',icon:'pumpkin_soup',food:9,heal:3,warmFood:3,cat:'food',desc:'热腾腾的南瓜羹，不仅大补饱食，还能迅速回暖体温！'});

/* Clothing & SC2 Layered Armor */
item('old_hat',{cn:'破旧帽子',icon:'old_hat',stack:1,armor:0.5,warm:0.6,slot:'head',cat:'armor',desc:'开局就穿在头上的旧帽子，聊胜于无。'});
item('old_tank_top',{cn:'旧背心',icon:'old_tank_top',stack:1,armor:0.5,warm:0.6,slot:'chest',cat:'armor',desc:'贴身的旧背心，可以再套一件外套或护甲。'});
item('old_shirt',{cn:'旧衬衫',icon:'old_shirt',stack:1,armor:0.5,warm:0.6,slot:'coat',cat:'armor',desc:'破旧的衬衫，穿在背心外面。'});
item('old_pants',{cn:'旧裤子',icon:'old_pants',stack:1,armor:0.5,warm:0.6,slot:'legs',cat:'armor',desc:'开局的旧裤子。'});
item('socks',{cn:'袜子',icon:'socks',stack:1,armor:0,warm:1.2,slot:'socks',cat:'armor',desc:'保暖的袜子，穿在鞋里面。'});
item('leather_sandals',{cn:'皮凉鞋',icon:'leather_sandals',stack:1,armor:0.5,warm:0.8,slot:'feet',cat:'armor',desc:'简单的皮凉鞋。'});
item('leather_hat',{cn:'皮帽',icon:'leather_hat',stack:1,armor:1,warm:1.4,slot:'head',cat:'armor',desc:'皮革缝制的帽子，护甲 +1，保暖 +1.4。'});
item('leather_shirt',{cn:'皮衣',icon:'leather_shirt',stack:1,armor:2,warm:2.2,slot:'chest',cat:'armor',desc:'皮革上衣，可以外加大衣或金属甲，保暖 +2.2。'});
item('leather_pants',{cn:'皮裤',icon:'leather_pants',stack:1,armor:2,warm:1.6,slot:'legs',cat:'armor',desc:'皮革长裤，护甲 +2，保暖 +1.6。'});
item('leather_boots',{cn:'皮靴',icon:'leather_boots',stack:1,armor:2,warm:2.0,slot:'feet',cat:'armor',desc:'皮革靴子，护甲 +2，保暖 +2.0。'});
item('fur_coat',{cn:'毛皮大衣',icon:'fur_coat',stack:1,armor:2.5,warm:4.5,slot:'coat',cat:'armor',desc:'厚实的毛皮大衣，套在衣服外面，极寒之地必备，保暖 +4.5。'});
item('copper_helmet',{cn:'铜头盔',icon:'copper_helmet',stack:1,armor:2.5,warm:0.5,slot:'head',cat:'armor',desc:'铸铜打造的头盔，防护扎实。'});
item('copper_chestplate',{cn:'铜胸甲',icon:'copper_chestplate',stack:1,armor:4.0,warm:0.5,slot:'coat',cat:'armor',desc:'套在内衣外的铜制胸甲，大幅减伤。'});
item('copper_leggings',{cn:'铜护腿',icon:'copper_leggings',stack:1,armor:3.0,warm:0.5,slot:'legs',cat:'armor',desc:'铜制护腿。'});
item('copper_boots',{cn:'铜战靴',icon:'copper_boots',stack:1,armor:2.0,warm:0.5,slot:'feet',cat:'armor',desc:'铜制战靴。'});
item('iron_helmet',{cn:'铁头盔',icon:'iron_helmet',stack:1,armor:3.5,warm:0.5,slot:'head',cat:'armor',desc:'坚固的锻铁头盔。'});
item('iron_chestplate',{cn:'铁胸甲',icon:'iron_chestplate',stack:1,armor:5.5,warm:0.5,slot:'coat',cat:'armor',desc:'厚重的锻铁胸甲，硬扛棕熊与狼人。'});
item('iron_leggings',{cn:'铁护腿',icon:'iron_leggings',stack:1,armor:4.5,warm:0.5,slot:'legs',cat:'armor',desc:'锻铁护腿。'});
item('iron_boots',{cn:'铁战靴',icon:'iron_boots',stack:1,armor:3.0,warm:0.5,slot:'feet',cat:'armor',desc:'锻铁战靴。'});
item('diamond_helmet',{cn:'钻石头盔',icon:'diamond_helmet',stack:1,armor:4.5,warm:0.8,slot:'head',cat:'armor',desc:'顶级钻石护头。'});
item('diamond_chestplate',{cn:'钻石胸甲',icon:'diamond_chestplate',stack:1,armor:7.0,warm:0.8,slot:'coat',cat:'armor',desc:'顶级钻石胸甲，提供最强防御。'});
item('diamond_leggings',{cn:'钻石护腿',icon:'diamond_leggings',stack:1,armor:5.5,warm:0.8,slot:'legs',cat:'armor',desc:'顶级钻石护腿。'});
item('diamond_boots',{cn:'钻石战靴',icon:'diamond_boots',stack:1,armor:4.0,warm:0.8,slot:'feet',cat:'armor',desc:'顶级钻石战靴。'});
item('saddle',{cn:'马鞍',icon:'saddle',stack:1,cat:'material',desc:'用皮革缝制。带在身上对准马或骆驼右键即可骑乘，潜行键或 R 下马。'});

B.smelt = {
  sand:{out:'glass',n:1,time:5.5},
  cobblestone:{out:'granite',n:1,time:5.5},
  clay:{out:'brick_item',n:1,time:5.5},
  copper_ore:{out:'copper_ingot',n:1,time:7.5},
  iron_ore:{out:'iron_ingot',n:1,time:9.5},
  germanium_ore:{out:'germanium',n:1,time:11},
  raw_meat:{out:'cooked_meat',n:1,time:6.5},
  raw_fish:{out:'cooked_fish',n:1,time:6},
  pumpkin:{out:'pumpkin_soup',n:1,time:6.5},
  dough:{out:'bread',n:1,time:6},
  rye:{out:'bread',n:1,time:7.5}
};
B.fuelOf = function(id){
  const it = IT[id];
  if(!it) return 0;
  if(it.fuel) return it.fuel;
  const b = B.byEn[id];
  if(b && b.fuel) return b.fuel;
  return 0;
};

const R = B.recipes = [];
function shaped(shape, key, out, n, lab){
  R.push({type:'shaped', shape, key, out, n:n||1, lab: lab||IT[out]&&IT[out].cn||out});
}
function shapeless(ings, out, n, lab){
  R.push({type:'shapeless', ings, out, n:n||1, lab: lab||IT[out]&&IT[out].cn||out});
}
const LOGS = ['oak_log','birch_log','spruce_log','poplar_log'];
shapeless([LOGS], 'planks', 4);
shaped(['X','X'], {X:['planks']}, 'stick', 4);
shaped(['XX','XX'], {X:['planks']}, 'workbench', 1);
shaped(['XXX','X X','XXX'], {X:['cobblestone']}, 'furnace', 1);
shaped(['XXX','X X','XXX'], {X:['planks']}, 'chest', 1);
shaped(['X','S'], {X:['coal'],S:['stick']}, 'torch', 4);
/* Fixed shapeless recipes: each element in `ings` is ONE required ingredient slot! */
shapeless(['stick','stick','stick','coal'], 'campfire', 1);
shaped([' S ','SXS',' S '], {S:['stick'],X:['planks']}, 'campfire', 1);
shaped(['XXX','XCX','XXX'], {X:['stick'],C:['coal']}, 'wicker_lamp', 1);
shaped(['XX','XX'], {X:['sand']}, 'sandstone', 1);
shaped(['X  ','XX ','XXX'], {X:['cobblestone']}, 'cobblestone_stairs', 4);
shaped(['X  ','XX ','XXX'], {X:['planks']}, 'wooden_stairs', 4);
shaped(['X  ','XX ','XXX'], {X:['granite']}, 'stone_stairs', 4);
shaped(['X  ','XX ','XXX'], {X:['marble']}, 'marble_stairs', 4);
shaped(['XXX'], {X:['cobblestone']}, 'cobblestone_slab', 6);
shaped(['XXX'], {X:['marble']}, 'marble_slab', 6);
shaped(['XXX'], {X:['planks']}, 'wooden_slab', 6);
shaped(['XXX'], {X:['dirt']}, 'dirt_slab', 6);
shaped(['XX','XX'], {X:['brick_item']}, 'brick', 1);
shaped(['PSP','SGS','PSP'], {P:['planks'],S:['stick'],G:['glass']}, 'framed_glass', 4);
shaped(['XX','XX','XX'], {X:['planks']}, 'wood_door', 2);
shaped(['XX','XX','XX'], {X:['iron_ingot']}, 'iron_door', 2);
shaped(['XXX','XXX'], {X:['planks']}, 'trapdoor', 2);
shaped(['SXS','SXS'], {S:['stick'],X:['planks']}, 'wood_fence', 4);
shaped(['S S','SSS','S S'], {S:['stick']}, 'ladder', 4);
shaped(['PXP','PGP','PPP'], {P:['planks'],X:['iron_ingot','copper_ingot'],G:['gunpowder']}, 'keg', 1);
shaped(['CCC','PPP'], {C:['cotton','fur','rye'],P:['planks']}, 'bed', 1);
shaped([' S ','SSS','SSS'], {S:['granite','cobblestone']}, 'tombstone', 1);
shaped(['XXX','XXX','XXX'], {X:['coal']}, 'solid_coal', 1);
shaped(['XXX','XXX','XXX'], {X:['iron_ingot']}, 'solid_iron', 1);
shaped(['XXX','XXX','XXX'], {X:['copper_ingot']}, 'solid_copper', 1);
shapeless(['solid_coal'], 'coal', 9);
shapeless(['solid_iron'], 'iron_ingot', 9);
shapeless(['solid_copper'], 'copper_ingot', 9);
shapeless(['rye','rye'], 'flour', 2);
shapeless(['flour','flour'], 'dough', 2);
shapeless(['rye','rye','rye'], 'bread', 1);
shapeless(['sulfur','saltpeter','coal'], 'gunpowder', 4);
shapeless(['cotton','cotton'], 'string', 2);
shaped([' SX','S X',' SX'], {S:['stick'],X:['string']}, 'bow', 1);
shaped(['X','S','F'], {X:['cobblestone','iron_ingot','copper_ingot'],S:['stick'],F:['feather']}, 'arrow', 6);
shaped(['I I',' I '], {I:['iron_ingot']}, 'bucket', 1);
shaped([' I ','ICI',' I '], {I:['iron_ingot'],C:['copper_ingot','germanium']}, 'compass', 1);
for(const t of Object.keys(B.tiers)){
  const mat = t === 'wood' ? ['planks'] : t === 'stone' ? ['cobblestone'] : t === 'copper' ? ['copper_ingot'] : t === 'iron' ? ['iron_ingot'] : ['diamond'];
  shaped(['XXX',' S ',' S '], {X:mat,S:['stick']}, t+'_pickaxe', 1);
  shaped(['XX ','XS ',' S '], {X:mat,S:['stick']}, t+'_axe', 1);
  shaped([' X ',' S ',' S '], {X:mat,S:['stick']}, t+'_shovel', 1);
  shaped([' X ',' X ',' S '], {X:mat,S:['stick']}, t+'_machete', 1);
  shaped(['X  ',' S ',' S '], {X:mat,S:['stick']}, t+'_spear', 1);
}
shaped(['XXX','X X'], {X:['leather']}, 'leather_hat', 1);
shaped(['X X','XXX','XXX'], {X:['leather']}, 'leather_shirt', 1);
shaped(['XXX','X X','X X'], {X:['leather']}, 'leather_pants', 1);
shaped(['X X','X X'], {X:['leather']}, 'leather_boots', 1);
shaped(['XX'], {X:['cotton','leather']}, 'socks', 1);
shaped(['XXX'], {X:['leather']}, 'leather_sandals', 1);
shaped(['XXX','XXX','XXX'], {X:['fur']}, 'fur_coat', 1);
shaped(['XXX','X X','XXX'], {X:['leather']}, 'saddle', 1);
for(const [tier, mat] of [['copper','copper_ingot'],['iron','iron_ingot'],['diamond','diamond']]){
  shaped(['XXX','X X'], {X:[mat]}, tier+'_helmet', 1);
  shaped(['X X','XXX','XXX'], {X:[mat]}, tier+'_chestplate', 1);
  shaped(['XXX','X X','X X'], {X:[mat]}, tier+'_leggings', 1);
  shaped(['X X','X X'], {X:[mat]}, tier+'_boots', 1);
}

B.matchShaped = function(shape, key, grid, gw, gh){
  const sh = shape.length, sw = shape[0].length;
  for(let oy=0; oy<=gh-sh; oy++){
    for(let ox=0; ox<=gw-sw; ox++){
      let ok = true;
      for(let y=0;y<gh && ok;y++){
        for(let x=0;x<gw && ok;x++){
          const c = (x>=ox && x<ox+sw && y>=oy && y<oy+sh) ? shape[y-oy][x-ox] : ' ';
          const g = grid[y*gw+x];
          if(c === ' '){ if(g) ok = false; }
          else { const allowed = key[c]; if(!g || allowed.indexOf(g) < 0) ok = false; }
        }
      }
      if(ok) return true;
    }
  }
  return false;
};
B.findRecipe = function(grid, gw, gh){
  let used = 0;
  for(let i=0;i<grid.length;i++) if(grid[i]) used++;
  if(!used) return null;
  for(const r of R){
    if(r.type === 'shaped'){
      if(B.matchShaped(r.shape, r.key, grid, gw, gh)) return r;
    } else {
      if(r.ings.length !== used) continue;
      const pool = grid.filter(x=>x).slice();
      let ok = true;
      for(const ing of r.ings){
        const list = Array.isArray(ing) ? ing : [ing];
        let found = false;
        for(let i=0;i<pool.length;i++){
          if(list.indexOf(pool[i]) >= 0){ pool.splice(i,1); found = true; break; }
        }
        if(!found){ ok = false; break; }
      }
      if(ok && pool.length === 0) return r;
    }
  }
  return null;
};
B.recipeFor = function(itemId){
  for(const r of R){
    const out = typeof r.out === 'string' ? r.out : r.out.id;
    if(out === itemId) return r;
  }
  return null;
};
B.smeltFor = function(itemId){
  const s = B.smelt[itemId];
  if(s) return {out:s.out, n:s.n, time:s.time};
  return null;
};
B.itemName = function(id){ return IT[id] ? IT[id].cn : (B.byEn[id] ? B.byEn[id].cn : id); };
B.placeOf = function(id){ const it = IT[id]; return it ? it.place : undefined; };
B.isTool = function(id){ const it = IT[id]; return !!(it && it.tool); };
B.maxDur = function(id){ const it = IT[id]; return it && it.dur ? it.dur : 0; };
})();
