(function(){
'use strict';
const SC = window.SC;
const U = SC.U, B = SC.B, TJ = SC.TJ, M4 = U.m4;

const R = SC.R = {
  gl:null, canvas:null, ready:false, sections:new Map(), stats:{draws:0, verts:0, frames:0},
  mobile:false, quality:2, w:1, h:1, scale:1, mem:0, uvScale:[1,1], allocW:1, allocH:1
};

const QUAL = [
  {scale:0.62, shadow:0, shadowSize:512, ssao:0, bloom:0, godray:0, pom:0, cascades:0, particles:120, normalMap:0, water:0, fxaa:0, dpr:1.0},
  {scale:0.78, shadow:1, shadowSize:1024, ssao:0, bloom:1, godray:0, pom:0, cascades:1, particles:240, normalMap:0, water:0, fxaa:1, dpr:1.25},
  {scale:0.92, shadow:1, shadowSize:1024, ssao:1, bloom:1, godray:1, pom:0, cascades:2, particles:420, normalMap:1, water:1, fxaa:1, dpr:1.5},
  {scale:1.0, shadow:1, shadowSize:2048, ssao:1, bloom:1, godray:1, pom:1, cascades:2, particles:700, normalMap:1, water:1, fxaa:1, dpr:2.0}
];
R.QUAL = QUAL;

const COMMON = `
precision highp float;
precision highp int;
uniform float u_skyDetail;
const vec3 LIGHT_DIR_N = vec3(0.0,1.0,0.0);
float hash11(float p){ p=fract(p*0.1031); p*=p+33.33; p*=p+p; return fract(p); }
float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*0.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float hash13(vec3 p){ p=fract(p*0.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  float a=hash12(i), b=hash12(i+vec2(1,0)), c=hash12(i+vec2(0,1)), d=hash12(i+vec2(1,1));
  return mix(mix(a,b,f.x), mix(c,d,f.x), f.y); }
float fbm2(vec2 p){ float s=0.0,a=0.5; float oct=u_skyDetail; for(int i=0;i<5;i++){ if(float(i)>=oct) break; s+=a*vnoise(p); p*=2.03; a*=0.5; } return s; }
float vnoise3(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  float n000=hash13(i), n100=hash13(i+vec3(1,0,0)), n010=hash13(i+vec3(0,1,0)), n110=hash13(i+vec3(1,1,0));
  float n001=hash13(i+vec3(0,0,1)), n101=hash13(i+vec3(1,0,1)), n011=hash13(i+vec3(0,1,1)), n111=hash13(i+vec3(1,1,1));
  return mix(mix(mix(n000,n100,f.x),mix(n010,n110,f.x),f.y),mix(mix(n001,n101,f.x),mix(n011,n111,f.x),f.y),f.z); }
`;

const SKY_FN = `
vec3 skyColor(vec3 rd, vec3 sunDir, float day, float cloudCover, float t){
  float y = max(rd.y, 0.0);
  vec3 zen = mix(vec3(0.020,0.030,0.085), vec3(0.095,0.275,0.700), day);
  vec3 hor = mix(vec3(0.050,0.060,0.110), vec3(0.560,0.710,0.890), day);
  vec3 sunAz = normalize(vec3(sunDir.x, 0.0, sunDir.z)+vec3(0.0001,0,0.0001));
  float sd = max(dot(normalize(vec3(rd.x,0.0,rd.z)+vec3(0.0001,0,0.0001)), sunAz), 0.0);
  float sunset = clamp(1.0 - abs(sunDir.y)*2.6, 0.0, 1.0);
  hor = mix(hor, vec3(1.05,0.42,0.15), sunset*sunset*pow(sd,1.6)*0.95);
  zen = mix(zen, vec3(0.26,0.20,0.42), sunset*0.5);
  vec3 col = mix(hor, zen, pow(y, 0.55));
  float sunAmt = max(dot(rd, sunDir), 0.0);
  col += vec3(1.0,0.9,0.72) * pow(sunAmt, 1400.0) * 55.0 * day;
  col += vec3(1.0,0.62,0.30) * pow(sunAmt, 24.0) * (0.32*day+0.03) * (1.0+sunset*2.0);
  col += vec3(1.0,0.85,0.6) * pow(sunAmt, 4.0) * 0.08 * day;
  float moonAmt = max(dot(rd, -sunDir), 0.0);
  col += vec3(0.85,0.9,1.05) * pow(moonAmt, 900.0) * 22.0 * (1.0-day);
  col += vec3(0.5,0.6,0.9) * pow(moonAmt, 40.0) * 0.10 * (1.0-day);
  if(day < 0.55 && rd.y > -0.05){
    vec3 sp = rd*110.0;
    vec3 ip = floor(sp);
    float h = hash13(ip);
    if(h > 0.966){
      vec3 c = vec3(0.2,0.2,0.2) + vec3(hash13(ip+1.7), hash13(ip+3.1), hash13(ip+5.3))*0.6;
      float d = length(fract(sp)-c);
      float tw = 0.65+0.35*sin(t*2.5+h*100.0);
      float br = 1.2 + h*4.4;
      col += vec3(0.9,0.94,1.0) * smoothstep(0.16,0.0,d) * (1.0-day*1.8) * tw * br;
    }
  }
  if(cloudCover > 0.01 && rd.y > 0.015){
    vec2 cp = rd.xz/rd.y*0.55;
    float n = fbm2(cp*0.35 + vec2(t*0.006, t*0.0016));
    float n2 = fbm2(cp*0.8 - vec2(t*0.01, t*0.004));
    float d = n*0.7+n2*0.3;
    float cov = smoothstep(1.0-cloudCover-0.16, 1.0-cloudCover+0.14, d);
    float thick = smoothstep(1.0-cloudCover+0.05, 1.0-cloudCover+0.4, d);
    vec3 cc = mix(vec3(0.55,0.6,0.7), vec3(1.25,1.2,1.15), day);
    cc *= mix(1.0, 0.62, thick);
    cc += vec3(1.0,0.75,0.45)*pow(max(dot(rd, sunDir),0.0),6.0)*0.5*day;
    float mask = clamp(rd.y*5.0, 0.0, 1.0) * (1.0 - smoothstep(0.75,0.95,thick)*0.35);
    col = mix(col, cc*mix(0.5,1.0,day)+ (1.0-day)*vec3(0.02,0.03,0.05), cov*mask*0.92);
  }
  /* overcast: rain/snow skies must not stay bright blue behind a grey fog */
  float overcast = smoothstep(0.28, 0.85, cloudCover);
  vec3 flatSky = mix(vec3(0.075,0.085,0.105), vec3(0.58,0.63,0.70), day);
  col = mix(col, flatSky, overcast*0.68);
  return col;
}
`;

function buildPrograms(){
  const gl = R.gl;
  function compile(type, src){
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if(!gl.getShaderParameter(s, gl.COMPILE_STATUS)){
      const log = gl.getShaderInfoLog(s);
      SC.log('SHADER ERROR: '+log+'\n'+src.split('\n').slice(0,4).join('\n'));
      throw new Error('shader compile: '+log);
    }
    return s;
  }
  function prog(vs, fs, name){
    const p = {p: gl.createProgram(), u:{}, tag:name};
    gl.attachShader(p.p, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(p.p, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p.p);
    if(!gl.getProgramParameter(p.p, gl.LINK_STATUS)) throw new Error('link '+name+': '+gl.getProgramInfoLog(p.p));
    return p;
  }
  R.prog = {};

  const TERRAIN_VS = `#version 300 es
  precision highp float; precision highp int;
  layout(location=0) in uvec3 a_pos;
  layout(location=1) in uint a_face;
  layout(location=2) in uint a_tile;
  layout(location=3) in uvec2 a_uv;
  layout(location=4) in uvec4 a_ao;
  layout(location=5) in uvec4 a_light;
  uniform mat4 u_vp;
  uniform vec3 u_chunkOrigin;
  uniform float u_time;
  uniform float u_sway;
  out vec3 v_world; out vec3 v_normal; out vec2 v_uv;
  out float v_ao; out float v_sky; out float v_blk;
  flat out uint v_tile; flat out uint v_flags; flat out uint v_face;
  out vec3 v_tan; out vec3 v_bitan;
  const vec3 NORMALS[6] = vec3[6](vec3(1.,0.,0.),vec3(-1.,0.,0.),vec3(0.,1.,0.),vec3(0.,-1.,0.),vec3(0.,0.,1.),vec3(0.,0.,-1.));
  const vec3 TANS[6] = vec3[6](vec3(0.,0.,1.),vec3(0.,0.,-1.),vec3(0.,0.,1.),vec3(1.,0.,0.),vec3(1.,0.,0.),vec3(-1.,0.,0.));
  const vec3 BITS[6] = vec3[6](vec3(0.,1.,0.),vec3(0.,1.,0.),vec3(1.,0.,0.),vec3(0.,0.,1.),vec3(0.,1.,0.),vec3(0.,1.,0.));
  void main(){
    vec3 pos = u_chunkOrigin + vec3(float(a_pos.x)/16.0, float(a_pos.y)/8.0, float(a_pos.z)/16.0);
    uint face = a_face & 7u;
    uint k = (a_uv.y>127u?2u:0u) + (a_uv.x>127u?1u:0u);
    uint sk = (k<2u) ? ((a_light.x >> (k*4u)) & 15u) : ((a_light.y >> ((k-2u)*4u)) & 15u);
    uint bl = (k<2u) ? ((a_light.z >> (k*4u)) & 15u) : ((a_light.w >> ((k-2u)*4u)) & 15u);
    if((a_face & 16u) != 0u){
      /* Rooted sway: only the top vertices of a cross plane move, so a tuft
         bends from its base instead of sliding across the ground. */
      float grip = (a_uv.y > 127u) ? 1.0 : 0.0;
      float phase = u_time*1.35 + pos.x*0.62 + pos.z*0.71;
      pos.x += sin(phase)*0.070*u_sway*grip;
      pos.z += cos(phase*0.87)*0.055*u_sway*grip;
      pos.y += sin(phase*0.6)*0.012*u_sway*grip;
    }
    v_world = pos; v_normal = NORMALS[face]; v_uv = vec2(a_uv)/255.0;
    v_ao = float(a_ao[k])/255.0; v_sky = float(sk)/15.0; v_blk = float(bl)/15.0;
    v_tile = a_tile; v_flags = a_face; v_face = face;
    v_tan = TANS[face]; v_bitan = BITS[face];
    gl_Position = u_vp * vec4(pos, 1.0);
  }`;

  const SHADOW_GLSL = `
  uniform sampler2D u_shadow0; uniform sampler2D u_shadow1;
  uniform mat4 u_shadowVP0; uniform mat4 u_shadowVP1;
  uniform float u_shadowSplit; uniform float u_shadowRange; uniform float u_shadowBias;
  uniform float u_shadowEnable;
  float shadowSample(sampler2D tex, mat4 vp, vec3 p, vec3 N){
    /* The old constant bias worked out to ~0.4 world units of depth, so a
       contact shadow sat visibly away from the object casting it.  u_shadowBias
       is now derived on the host from the shadow map resolution (about two
       texels of the ortho depth range) and only grows at grazing angles. */
    vec4 lp = vp * vec4(p + N*0.035, 1.0);
    vec3 c = lp.xyz/lp.w;
    if(c.x<-1.0||c.x>1.0||c.y<-1.0||c.y>1.0||c.z>1.0) return 1.0;
    c = c*0.5+0.5;
    float ndl = max(dot(N, u_sunDir), 0.0);
    float bias = u_shadowBias * (1.0 + 3.0*(1.0-ndl));
    vec2 texel = 1.0/vec2(textureSize(tex,0));
    float s = 0.0;
    for(int y=-1;y<=1;y++){ for(int x=-1;x<=1;x++){
      float d = texture(tex, c.xy + vec2(float(x),float(y))*texel).r;
      s += (c.z - bias > d) ? 0.0 : 1.0;
    }}
    return s/9.0;
  }
  float shadowAt(vec3 p, vec3 N){
    if(u_shadowEnable < 0.5) return 1.0;
    float dist = distance(u_camPos, p);
    if(dist < u_shadowSplit) return shadowSample(u_shadow0, u_shadowVP0, p, N);
    if(dist < u_shadowRange) return shadowSample(u_shadow1, u_shadowVP1, p, N);
    return 1.0;
  }`;

  const TERRAIN_FS = `#version 300 es
  precision highp float; precision highp int; precision highp sampler2DArray;
  in vec3 v_world; in vec3 v_normal; in vec2 v_uv;
  in float v_ao; in float v_sky; in float v_blk;
  flat in uint v_tile; flat in uint v_flags; flat in uint v_face;
  in vec3 v_tan; in vec3 v_bitan;
  uniform sampler2DArray u_atlas; uniform sampler2DArray u_normals; uniform sampler2D u_rough;
  uniform float u_tileCount;
  uniform vec3 u_camPos; uniform vec3 u_sunDir; uniform vec3 u_sunColor;
  uniform vec3 u_skyAmbient; uniform vec3 u_blockColor; uniform vec3 u_fogColor;
  uniform vec3 u_grassTint; uniform vec3 u_foliageTint; uniform vec3 u_spruceTint;
  uniform vec3 u_fogSun;
  uniform float u_fogRange; uniform float u_fogStart; uniform float u_pom; uniform float u_alphaTest; uniform float u_aoScale; uniform float u_useNormal;
  uniform float u_specular; uniform float u_underwater; uniform vec2 u_screenSize;
  out vec4 outColor;
  ${SHADOW_GLSL}
  void main(){
    vec3 viewDir = normalize(u_camPos - v_world);
    vec2 uv = v_uv;
    vec3 baseN = normalize(v_normal);
    if(u_pom > 0.5 && (v_flags & 24u) == 0u){
      mat3 tbn = mat3(normalize(v_tan), normalize(v_bitan), baseN);
      vec3 vd = normalize(transpose(tbn) * (-viewDir));
      vec2 duv = vd.xy / max(abs(vd.z), 0.3) * 0.045;
      float depth = 0.0;
      for(int i=0;i<6;i++){
        float h = texture(u_normals, vec3(v_uv - duv*depth, float(v_tile))).a;
        if(h >= depth) break;
        depth += 1.0/6.0;
      }
      uv = v_uv - duv*depth;
    }
    vec4 tex = texture(u_atlas, vec3(uv, float(v_tile)));
    if(tex.a < u_alphaTest) discard;
    vec3 alb = tex.rgb;
    if((v_flags & 96u) == 96u) alb *= u_spruceTint;
    else if((v_flags & 64u) != 0u) alb *= u_foliageTint;
    else if((v_flags & 32u) != 0u) alb *= u_grassTint;
    vec3 nrm = baseN;
    if(u_useNormal > 0.5 && (v_flags & 16u) == 0u){
      vec3 nms = texture(u_normals, vec3(uv, float(v_tile))).rgb*2.0-1.0;
      nrm = normalize(v_tan*nms.x + v_bitan*nms.y + baseN*nms.z);
    }
    float dist = distance(u_camPos, v_world);
    float shadow = shadowAt(v_world, nrm);
    float ndl = max(dot(nrm, u_sunDir), 0.0);
    float sky = v_sky, blk = v_blk;
    sky = max(sky, 0.06);
    if((v_flags & 96u) != 0u) sky = max(sky, 0.32);
    bool foliage = (v_flags & 64u) != 0u || (v_flags & 16u) != 0u;
    float wrap = foliage ? clamp((dot(nrm, u_sunDir)+0.35)/1.35, 0.0, 1.0) : ndl;
    vec3 direct = u_sunColor * (wrap * shadow * clamp(sky*1.4, 0.0, 1.0));
    float aoS = mix(1.0, v_ao, u_aoScale);
    /* hemisphere ambient, tightened by baked AO so crevices read as contacts */
    vec3 ambient = u_skyAmbient * sky * mix(0.38, 1.0, aoS);
    vec3 blockc = u_blockColor * blk * mix(0.6,1.0,aoS);
    /* cheap fake GI: warm ground bounce on vertical-ish faces */
    vec3 bounce = u_blockColor * (0.055 * sky * (1.0 - abs(nrm.y)));
    vec2 mtl = texture(u_rough, vec2((float(v_tile)+0.5)/u_tileCount, 0.5)).rg;
    float rough = mtl.r, metal = mtl.g;
    vec3 spec = vec3(0.0);
    if(u_specular > 0.5 && rough < 0.85){
      vec3 h = normalize(u_sunDir + viewDir);
      float s = pow(max(dot(nrm, h), 0.0), mix(90.0, 8.0, rough)) * (1.0-rough);
      float fres = pow(1.0 - max(dot(nrm, viewDir), 0.0), 4.0);
      /* metals tint their highlight with their own colour and reflect harder */
      vec3 tint = mix(vec3(1.0), alb, metal);
      spec = u_sunColor * tint * s * shadow * sky * mix(0.40, 0.95, metal) * (0.42 + fres*0.35);
    }
    vec3 col = alb * (ambient + blockc + bounce + direct) + spec;
    if((v_flags & 128u) != 0u) col += alb*1.8;
    float fog = smoothstep(u_fogStart, u_fogStart+u_fogRange, dist);
    fog = clamp(fog, 0.0, 1.0);
    float sunFog = pow(max(dot(normalize(-viewDir), u_sunDir), 0.0), 6.0);
    vec3 fc = mix(u_fogColor, u_fogSun, sunFog*0.5);
    col = mix(col, fc, fog);
    if(u_underwater > 0.5) col = mix(col, vec3(0.04,0.13,0.22), clamp(dist*0.02,0.0,0.75));
    outColor = vec4(col, 1.0);
  }`;
  R.prog.terrain = prog(TERRAIN_VS, TERRAIN_FS, 'terrain');

  const SHADOW_VS = `#version 300 es
  precision highp float; precision highp int;
  layout(location=0) in uvec3 a_pos;
  layout(location=1) in uint a_face;
  layout(location=2) in uint a_tile;
  layout(location=3) in uvec2 a_uv;
  uniform mat4 u_vp; uniform vec3 u_chunkOrigin; uniform float u_time; uniform float u_sway;
  out vec2 v_uv; flat out uint v_tile; flat out uint v_flags;
  void main(){
    vec3 pos = u_chunkOrigin + vec3(float(a_pos.x)/16.0, float(a_pos.y)/8.0, float(a_pos.z)/16.0);
    if((a_face & 16u) != 0u){
      float grip = (a_uv.y > 127u) ? 1.0 : 0.0;
      float phase = u_time*1.35 + pos.x*0.62 + pos.z*0.71;
      pos.x += sin(phase)*0.070*u_sway*grip; pos.z += cos(phase*0.87)*0.055*u_sway*grip;
    }
    v_uv = vec2(a_uv)/255.0; v_tile = a_tile; v_flags = a_face;
    gl_Position = u_vp * vec4(pos, 1.0);
  }`;
  const SHADOW_FS = `#version 300 es
  precision highp float; precision highp int; precision highp sampler2DArray;
  in vec2 v_uv; flat in uint v_tile; flat in uint v_flags;
  uniform sampler2DArray u_atlas;
  void main(){
    /* Cross planes (grass, flowers, saplings) are excluded from the shadow
       pass: hundreds of one-texel blades produce a grey smear that reads as a
       rendering artefact rather than a shadow. */
    if((v_flags & 16u) != 0u) discard;
  }`;
  R.prog.shadow = prog(SHADOW_VS, SHADOW_FS, 'shadow');

  const SKY_FS = `#version 300 es
  precision highp float; precision highp int;
  in vec2 v_uv;
  uniform mat4 u_invVP; uniform vec3 u_camPos; uniform vec3 u_sunDir;
  uniform float u_day; uniform float u_cloudCover; uniform float u_time; uniform float u_aspect;
  out vec4 outColor;
  ${COMMON}
  ${SKY_FN}
  void main(){
    vec2 ndc = v_uv*2.0-1.0;
    vec4 p = u_invVP * vec4(ndc, 1.0, 1.0);
    vec3 rd = normalize(p.xyz/p.w - u_camPos);
    vec3 col = skyColor(rd, u_sunDir, u_day, u_cloudCover, u_time);
    outColor = vec4(col, 1.0);
  }`;
  R.prog.sky = prog(`#version 300 es
  precision highp float;
  layout(location=0) in vec2 a_pos;
  out vec2 v_uv;
  void main(){ v_uv = a_pos*0.5+0.5; gl_Position = vec4(a_pos, 1.0, 1.0); }`, SKY_FS, 'sky');

  const WATER_VS = TERRAIN_VS;
  const WATER_FS = `#version 300 es
  precision highp float; precision highp int; precision highp sampler2D;
  precision highp sampler2DArray;
  in vec3 v_world; in vec3 v_normal; in vec2 v_uv;
  in float v_ao; in float v_sky; in float v_blk;
  flat in uint v_tile; flat in uint v_flags; flat in uint v_face;
  uniform sampler2DArray u_atlas; uniform sampler2DArray u_normals;
  uniform sampler2D u_scene; uniform sampler2D u_depth;
  uniform vec3 u_camPos; uniform vec3 u_sunDir; uniform vec3 u_sunColor; uniform vec3 u_skyAmbient;
  uniform vec3 u_fogColor; uniform vec3 u_fogSun; uniform float u_fogRange; uniform float u_fogStart; uniform float u_time;
  uniform mat4 u_invProj; uniform vec2 u_screenSize; uniform float u_ssr;
  uniform float u_near; uniform float u_far; uniform vec2 u_uvScale;
  out vec4 outColor;
  ${SHADOW_GLSL}
  float linDepth(float d){
    float n = u_near, f = u_far;
    float z = d*2.0-1.0;
    return (2.0*n*f)/(f+n-z*(f-n));
  }
  vec3 viewPos(vec2 uv){
    float d = texture(u_depth, uv).r;
    vec4 c = vec4(uv*2.0-1.0, d*2.0-1.0, 1.0);
    vec4 v = u_invProj * c;
    return v.xyz/v.w;
  }
  vec3 skyApprox(vec3 rd){
    float day = clamp(u_sunDir.y*2.0+0.35, 0.0, 1.0);
    vec3 hor = mix(vec3(0.02,0.03,0.06), vec3(0.6,0.72,0.86), day);
    vec3 zen = mix(vec3(0.022,0.03,0.085), vec3(0.16,0.34,0.72), day);
    vec3 col = mix(hor, zen, clamp(rd.y*2.0,0.0,1.0));
    float s = pow(max(dot(rd,u_sunDir),0.0), 8.0);
    col += u_sunColor*s*0.4;
    return col;
  }
  void main(){
    vec2 suv = gl_FragCoord.xy/u_screenSize;
    vec2 stex = suv*u_uvScale;
    vec3 V = normalize(u_camPos - v_world);
    /* Glass / ice share the translucent pass with water but keep their own
       albedo; a flag bit selects this branch. */
    if((v_flags & 32u) != 0u){
      vec4 gt = texture(u_atlas, vec3(v_uv, float(v_tile)));
      if(gt.a < 0.04) discard;
      float fres = pow(1.0 - max(dot(normalize(v_normal), V), 0.0), 3.0);
      vec3 col = gt.rgb;
      col += u_skyAmbient * fres * 0.55;
      float dist = distance(u_camPos, v_world);
      float fog = smoothstep(u_fogStart, u_fogStart+u_fogRange, dist);
      col = mix(col, u_fogColor, fog);
      outColor = vec4(col, clamp(gt.a*0.80 + fres*0.25, 0.0, 0.95));
      return;
    }
    bool side = abs(v_normal.y) < 0.5;
    float dist = distance(u_camPos, v_world);
    float fog = smoothstep(u_fogStart, u_fogStart+u_fogRange, dist);

    /* Thickness of the water column in front of the scene: drives colour,
       refraction strength, opacity and shoreline foam. */
    float sceneZ = texture(u_depth, stex).r;
    float thick = 0.0;
    if(sceneZ < 0.9999) thick = clamp(linDepth(sceneZ) - linDepth(gl_FragCoord.z), 0.0, 16.0);

    vec2 g = vec2(0.0);
    if(!side){
      /* Three world-space wave trains plus a rippling normal map. Sampling by
         world XZ (instead of the 1x1 face UV) keeps the waves continuous
         across block borders instead of repeating every metre. */
      vec2 wp = v_world.xz;
      /* three incommensurate trains: a single sine read as regular scan lines
         across the lake at grazing angles */
      g += vec2(cos(wp.x*0.61 + u_time*1.02), sin(wp.y*0.73 - u_time*0.88))*0.048;
      g += vec2(cos(wp.x*1.37 - wp.y*0.91 + u_time*1.83), sin(wp.x*0.83 + wp.y*1.63 - u_time*1.37))*0.030;
      g += vec2(cos(wp.x*3.07 + wp.y*2.71 - u_time*2.59), sin(wp.x*2.89 - wp.y*3.31 + u_time*2.21))*0.015;
      /* Sample the ripple sheet by world position: repeating it once per
         block (face UV) draws a visible grid of seams at grazing angles. */
      vec2 wuv = v_world.xz*0.55 + vec2(u_time*0.018, u_time*0.011);
      /* explicit LOD: automatic mip selection on a grazing water plane jumps
         between levels and draws visible horizontal bands across the lake */
      vec3 nm = textureLod(u_normals, vec3(wuv, float(v_tile)), 1.0).rgb*2.0-1.0;
      vec3 nm2 = textureLod(u_normals, vec3(wuv*2.7 - vec2(u_time*0.023, u_time*0.017), float(v_tile)), 1.0).rgb*2.0-1.0;
      g += (nm.xy*0.6 + nm2.xy*0.4)*0.075;
    }
    /* fade the high-frequency ripples with distance: at grazing angles they
       alias into horizontal scan lines near the horizon */
    float waveFade = 1.0 - smoothstep(24.0, 80.0, dist);
    g *= waveFade;
    vec3 N = side ? normalize(v_normal) : normalize(vec3(g.x, 1.0, g.y));
    float NdV = max(dot(N, V), 0.0);
    float F = 0.03 + 0.97*pow(1.0-NdV, 5.0);

    vec3 refl;
    if(side){
      refl = u_skyAmbient*1.4;
    } else {
      vec3 R = reflect(-V, N);
      refl = skyApprox(R);
      if(u_ssr > 0.5){
        vec2 ruv = suv + R.xz*0.30/(1.0+abs(R.y));
        if(ruv.x>0.01&&ruv.x<0.99&&ruv.y>0.01&&ruv.y<0.99){
          float sd = texture(u_depth, ruv*u_uvScale).r;
          if(sd < 0.9999) refl = mix(refl, texture(u_scene, ruv*u_uvScale).rgb, 0.55);
        }
      }
    }

    vec2 ruv = (suv + N.xz*clamp(thick*0.035, 0.0, 0.05))*u_uvScale;
    vec3 refr = texture(u_scene, clamp(ruv, vec2(0.0), vec2(1.0))).rgb;
    vec3 deep = vec3(0.012, 0.080, 0.150);
    vec3 shallow = vec3(0.090, 0.360, 0.410);
    vec3 body = mix(shallow, deep, clamp(thick/4.5, 0.0, 1.0));
    if(side) body *= 0.72;
    vec3 under = mix(refr*0.85, body, clamp(0.22 + thick*0.20, 0.0, 0.88));

    float sh = shadowAt(v_world, N);
    vec3 H = normalize(u_sunDir+V);
    float ndh = max(dot(N,H), 0.0);
    float glint = pow(ndh, 1000.0)*3.2 + pow(ndh, 70.0)*0.24;
    vec3 sunlit = u_sunColor * glint * sh * clamp(v_sky*1.6, 0.0, 1.0) * mix(0.30,1.0,waveFade);
    vec3 col = mix(under, refl, F*0.90);
    col += sunlit;
    /* shore foam + a faint foam line on wave crests */
    if(!side){
      float foamBand = smoothstep(0.30, 0.0, thick);
      float ripple = 0.5 + 0.5*sin(v_world.x*4.2 + v_world.z*3.7 + u_time*2.6);
      col = mix(col, vec3(0.78,0.86,0.88), foamBand*ripple*0.26*sh);
      col += vec3(0.10,0.14,0.15)*smoothstep(0.25,0.0,abs(sin(v_world.x*0.7+u_time*0.8)*0.2-0.1))*0.4;
    }
    float alpha = side ? 0.88 : clamp(0.40 + thick*0.14 + F*0.55, 0.0, 0.94);
    col = mix(col, mix(u_fogColor,u_fogSun,0.35), fog);
    outColor = vec4(col, alpha*(1.0-fog*0.35));
  }`;
  R.prog.water = prog(WATER_VS, WATER_FS, 'water');

  const ENTITY_VS = `#version 300 es
  precision highp float; precision highp int;
  layout(location=0) in vec3 a_pos;
  layout(location=1) in vec3 a_normal;
  layout(location=2) in vec2 a_uv;
  layout(location=3) in float a_patch;
  uniform mat4 u_vp; uniform mat4 u_model; uniform vec4 u_patches[6];
  out vec3 v_world; out vec3 v_normal; out vec2 v_uv;
  void main(){
    vec4 wp = u_model * vec4(a_pos, 1.0);
    v_world = wp.xyz; v_normal = normalize(mat3(u_model) * a_normal);
    vec4 r = u_patches[int(a_patch)];
    v_uv = r.xy + a_uv * r.zw;
    gl_Position = u_vp * wp;
  }`;
  const ENTITY_FS = `#version 300 es
  precision highp float; precision highp int; precision highp sampler2DArray;
  in vec3 v_world; in vec3 v_normal; in vec2 v_uv;
  uniform sampler2DArray u_atlas; uniform float u_tile;
  uniform vec4 u_color; uniform vec3 u_camPos; uniform vec3 u_sunDir; uniform vec3 u_sunColor;
  uniform vec3 u_skyAmbient; uniform vec3 u_blockColor; uniform vec3 u_fogColor;
  uniform float u_fogRange; uniform float u_fogStart; uniform float u_light; uniform float u_flags;
  out vec4 outColor;
  ${SHADOW_GLSL}
  void main(){
    vec4 tex = texture(u_atlas, vec3(v_uv, u_tile));
    float at = (u_flags > 3.5 && u_flags < 4.5) ? 0.03 : 0.4;
    if(tex.a < at) discard;
    vec3 alb = tex.rgb * u_color.rgb;
    if(u_flags > 3.5 && u_flags < 4.5){ outColor = vec4(alb, tex.a*u_color.a); return; }
    vec3 N = normalize(v_normal);
    vec3 col;
    if(u_flags > 1.5 && u_flags < 2.5){
      col = alb;
    } else {
      float sky = u_light;
      float ndl = max(dot(N, u_sunDir), 0.0);
      float shadow = u_shadowEnable>0.5 ? shadowAt(v_world, N) : 1.0;
      /* Hemispherical ambient: the sky dome lights upward-facing faces, the
         ground bounce lights downward-facing ones. Giving the two lobes clearly
         different colours is what restores form on pale albedos (sheep / duck /
         seagull) that used to clip to a flat white silhouette. */
      float hemi = clamp(N.y*0.5+0.5, 0.0, 1.0);
      vec3 skyPart = u_skyAmbient * sky;
      vec3 gndPart = u_skyAmbient * sky * vec3(0.34,0.29,0.24);
      vec3 ambient = mix(gndPart, skyPart, hemi);
      /* Occlusion-style contact darkening so limbs/torso separate from each
         other instead of merging into one bright mass. */
      float wrap = clamp((dot(N, u_sunDir)+0.30)/1.30, 0.0, 1.0);
      vec3 direct = u_sunColor * wrap * shadow * clamp(sky*1.4,0.0,1.0);
      col = alb * (ambient*0.72 + u_blockColor*0.30 + direct*0.80);
      /* rim light gives pale/white creatures a readable silhouette */
      vec3 V = normalize(u_camPos - v_world);
      float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
      col += u_sunColor * rim * 0.10 * shadow * clamp(sky,0.0,1.0);
      if(u_flags > 0.5 && u_flags < 1.5) col += alb*1.4;
    }
    float dist = distance(u_camPos, v_world);
    float fog = smoothstep(u_fogStart, u_fogStart+u_fogRange, dist);
    if(u_flags < 2.5) col = mix(col, u_fogColor, fog);
    outColor = vec4(col, 1.0);
  }`;
  R.prog.entity = prog(ENTITY_VS, ENTITY_FS, 'entity');
  R.prog.entityShadow = prog(ENTITY_VS, `#version 300 es
  precision highp float; precision highp int; precision highp sampler2DArray;
  in vec3 v_world; in vec3 v_normal; in vec2 v_uv;
  uniform sampler2DArray u_atlas; uniform float u_tile;
  void main(){ if(texture(u_atlas, vec3(v_uv, u_tile)).a < 0.4) discard; }`, 'entityShadow');

  const PART_VS = `#version 300 es
  precision highp float;
  layout(location=0) in vec3 a_pos;
  layout(location=1) in vec2 a_uv;
  layout(location=2) in vec4 a_color;
  uniform mat4 u_vp;
  out vec2 v_uv; out vec4 v_color; out vec3 v_world;
  void main(){ v_world=a_pos; v_uv=a_uv; v_color=a_color; gl_Position = u_vp*vec4(a_pos,1.0); }`;
  const PART_FS = `#version 300 es
  precision highp float; precision highp sampler2DArray;
  in vec2 v_uv; in vec4 v_color; in vec3 v_world;
  uniform sampler2DArray u_atlas; uniform float u_tile; uniform vec3 u_fogColor;
  uniform vec3 u_camPos; uniform float u_fogRange; uniform float u_fogStart;
  out vec4 outColor;
  void main(){
    vec4 t = texture(u_atlas, vec3(v_uv, u_tile));
    float a = t.a * v_color.a;
    if(a < 0.02) discard;
    vec3 col = t.rgb * v_color.rgb;
    float dist = distance(u_camPos, v_world);
    float fog = smoothstep(u_fogStart, u_fogStart+u_fogRange, dist);
    col = mix(col, u_fogColor, fog);
    outColor = vec4(col, a);
  }`;
  R.prog.particle = prog(PART_VS, PART_FS, 'particle');

  R.prog.line = prog(`#version 300 es
  precision highp float;
  layout(location=0) in vec3 a_pos; layout(location=1) in vec4 a_color;
  uniform mat4 u_vp; uniform mat4 u_model;
  out vec4 v_color;
  void main(){ v_color=a_color; gl_Position=u_vp*u_model*vec4(a_pos,1.0); }`, `#version 300 es
  precision highp float;
  in vec4 v_color; out vec4 outColor;
  void main(){ outColor=v_color; }`, 'line');

  const SSAO_FS = `#version 300 es
  precision highp float;
  in vec2 v_uv;
  uniform sampler2D u_depth; uniform mat4 u_invProj; uniform mat4 u_proj;
  uniform vec2 u_active; uniform vec2 u_uvScale; uniform float u_radius;
  out vec4 outColor;
  ${COMMON}
  vec3 getView(vec2 auv){
    float d = texture(u_depth, auv*u_uvScale).r;
    vec4 c = vec4(auv*2.0-1.0, d*2.0-1.0, 1.0);
    vec4 v = u_invProj*c;
    return v.xyz/v.w;
  }
  void main(){
    vec2 auv = gl_FragCoord.xy/u_active;
    if(texture(u_depth, auv*u_uvScale).r > 0.99995){ outColor=vec4(1.0,0.5,1.0,1.0); return; }
    vec3 P = getView(auv);
    if(P.z > -0.05){ outColor=vec4(1.0,0.5,1.0,1.0); return; }
    /* stable normal reconstructed from view-space neighbours */
    vec2 px = 1.0/u_active;
    vec3 Px = getView(auv + vec2(px.x, 0.0));
    vec3 Pm = getView(auv - vec2(px.x, 0.0));
    vec3 Py = getView(auv + vec2(0.0, px.y));
    vec3 Pn = getView(auv - vec2(0.0, px.y));
    vec3 N = normalize(cross(Px-Pm, Py-Pn));
    if(N.z < 0.0) N = -N;
    /* Interleaved-gradient noise: instead of a fresh random rotation and random
       per-sample radius for every pixel (which produced a dense television-snow
       grain that the depth-aware blur then refused to smooth on flat walls),
       every pixel shares one of four fixed rotation offsets and a fixed
       per-sample radius. Adjacent pixels therefore differ by a small, ordered
       step, so a 2x2 neighbourhood already averages the sampling error away and
       the remaining residual is a fine, low-amplitude pattern that the blur
       pass removes completely. Sample count is doubled to tighten the estimate
       itself. */
    const int NS = 16;
    /* four fixed rotation offsets, selected by the pixel's 2x2 position. GLSL ES
       3.00 has no array constructors, so this is an explicit selection chain. */
    int oi = (int(gl_FragCoord.x) & 1) + ((int(gl_FragCoord.y) & 1) << 1);
    vec2 rot;
    if(oi == 0)      rot = vec2( 0.7071, 0.7071);
    else if(oi == 1) rot = vec2( 0.9659, 0.2588);
    else if(oi == 2) rot = vec2(-0.8660, 0.5000);
    else             rot = vec2( 0.2588, 0.9659);
    vec3 t0 = vec3(rot.x, rot.y, 0.0);
    vec3 bt = normalize(cross(N, t0));
    vec3 tg = cross(bt, N);
    float occ = 0.0, valid = 0.0;
    for(int i=0;i<NS;i++){
      float fi = float(i);
      float a = fi*2.399963;
      float r = u_radius*(0.22 + 0.78*(fi+0.5)/float(NS));
      vec3 S = P + tg*cos(a)*r + bt*sin(a)*r + N*(r*0.55);
      vec4 clip = u_proj*vec4(S,1.0);
      if(clip.w <= 0.0) continue;
      vec2 suv = (clip.xy/clip.w)*0.5 + 0.5;
      if(suv.x<0.0||suv.x>1.0||suv.y<0.0||suv.y>1.0) continue;
      vec3 SP = getView(suv);
      float range = smoothstep(0.0, 1.0, u_radius/max(abs(P.z-SP.z), 1e-4));
      if(SP.z >= S.z + 0.02 && SP.z < P.z) occ += range;
      valid += 1.0;
    }
    float ao = valid>0.0 ? 1.0 - occ/valid : 1.0;
    /* The denoiser needs the surface normal; packing it into .gb of this same
       target means the blur can read it straight out instead of rebuilding it
       from four extra depth taps per pixel (and four more per kernel sample). */
    outColor = vec4(clamp(ao,0.0,1.0), N.x*0.5+0.5, N.y*0.5+0.5, 1.0);
  }`;
  R.prog.ssao = prog(`#version 300 es
  precision highp float;
  layout(location=0) in vec2 a_pos; out vec2 v_uv;
  void main(){ v_uv=a_pos*0.5+0.5; gl_Position=vec4(a_pos,1.0,1.0); }`, SSAO_FS, 'ssao');

  const BLUR_FS = `#version 300 es
  precision highp float;
  in vec2 v_uv;
  uniform sampler2D u_tex; uniform sampler2D u_depth;
  uniform vec2 u_texel; uniform float u_depthAware; uniform float u_upscale; uniform float u_mode;
  uniform mat4 u_invProj; uniform float u_normalAware; uniform vec2 u_uvScale;
  out vec4 outColor;
  /* inverse of the SSAO packing: N.z is always >= 0, so two components suffice */
  vec3 decNormal(vec2 gb){
    vec2 xy = gb*2.0-1.0;
    return vec3(xy, sqrt(max(0.0, 1.0-dot(xy,xy))));
  }
  void main(){
    vec4 c = texture(u_tex, v_uv);
    vec3 Nc = decNormal(c.gb);
    float centerD = texture(u_depth, v_uv*u_uvScale).r;
    vec4 sum = c; float wsum = 1.0;
    /* depth+normal aware AO denoise: on a flat surface every tap sits at the
       same depth and carries the same normal, so nothing is rejected and the
       full 5x5 kernel averages the residual sampling noise away; across a
       silhouette the rejecting taps drop out, which is what preserves the
       contact shadow. */
    for(int y=-2;y<=2;y++){ for(int x=-2;x<=2;x++){
      if(x==0 && y==0) continue;
      vec2 o = vec2(float(x),float(y))*u_texel;
      vec4 t = texture(u_tex, v_uv+o);
      float w = exp(-(float(x*x+y*y))/4.5);
      if(u_depthAware > 0.5){
        float d = texture(u_depth, (v_uv+o)*u_uvScale).r;
        w *= exp(-abs(d-centerD)*30.0);
      }
      if(u_normalAware > 0.5){
        w *= mix(1.0, clamp(dot(Nc,decNormal(t.gb))*0.5+0.5, 0.0, 1.0), 0.7);
      }
      sum += t*w; wsum += w;
    }}
    outColor = sum/max(wsum, 1e-4);
  }`;
  R.prog.blur = prog(`#version 300 es
  precision highp float;
  layout(location=0) in vec2 a_pos; out vec2 v_uv;
  void main(){ v_uv=a_pos*0.5+0.5; gl_Position=vec4(a_pos,1.0,1.0); }`, BLUR_FS, 'blur');

  const BRIGHT_FS = `#version 300 es
  precision highp float;
  in vec2 v_uv;
  uniform sampler2D u_tex; uniform float u_threshold; uniform vec2 u_texel;
  out vec4 outColor;
  void main(){
    vec3 c = vec3(0.0);
    c += texture(u_tex, v_uv + vec2(-1,-1)*u_texel).rgb;
    c += texture(u_tex, v_uv + vec2( 1,-1)*u_texel).rgb;
    c += texture(u_tex, v_uv + vec2(-1, 1)*u_texel).rgb;
    c += texture(u_tex, v_uv + vec2( 1, 1)*u_texel).rgb;
    c *= 0.25;
    float l = dot(c, vec3(0.2126,0.7152,0.0722));
    /* soft knee: nothing below the threshold blooms at all, and the response
       eases in over a small band instead of cutting on abruptly. Without this
       a bright sky (~0.8) sat above the threshold on every pixel and the whole
       frame washed out through the mip chain. */
    float knee = 0.35;
    float soft = clamp(l - u_threshold + knee, 0.0, 2.0*knee);
    soft = soft*soft/(4.0*knee + 1e-4);
    float w = max(soft, l - u_threshold) / max(l, 0.0001);
    outColor = vec4(c*clamp(w,0.0,1.0), 1.0);
  }`;
  R.prog.bright = prog(`#version 300 es
  precision highp float;
  layout(location=0) in vec2 a_pos; out vec2 v_uv;
  void main(){ v_uv=a_pos*0.5+0.5; gl_Position=vec4(a_pos,1.0,1.0); }`, BRIGHT_FS, 'bright');

  const DOWN_FS = `#version 300 es
  precision highp float;
  in vec2 v_uv; uniform sampler2D u_tex; uniform vec2 u_texel; uniform float u_add;
  out vec4 outColor;
  void main(){
    vec3 c = texture(u_tex, v_uv + vec2(-1.0,-1.0)*u_texel).rgb;
    c += texture(u_tex, v_uv + vec2( 1.0,-1.0)*u_texel).rgb;
    c += texture(u_tex, v_uv + vec2(-1.0, 1.0)*u_texel).rgb;
    c += texture(u_tex, v_uv + vec2( 1.0, 1.0)*u_texel).rgb;
    vec3 cc = texture(u_tex, v_uv).rgb;
    outColor = vec4(c*0.25*0.85 + cc*0.15, 1.0);
  }`;
  R.prog.down = prog(`#version 300 es
  precision highp float;
  layout(location=0) in vec2 a_pos; out vec2 v_uv;
  void main(){ v_uv=a_pos*0.5+0.5; gl_Position=vec4(a_pos,1.0,1.0); }`, DOWN_FS, 'down');

  const UP_FS = `#version 300 es
  precision highp float;
  in vec2 v_uv; uniform sampler2D u_tex; uniform vec2 u_texel; uniform float u_add;
  out vec4 outColor;
  void main(){
    vec3 c = texture(u_tex, v_uv + vec2(-1.0, 0.0)*u_texel).rgb * 2.0;
    c += texture(u_tex, v_uv + vec2( 1.0, 0.0)*u_texel).rgb * 2.0;
    c += texture(u_tex, v_uv + vec2(0.0, -1.0)*u_texel).rgb * 2.0;
    c += texture(u_tex, v_uv + vec2(0.0,  1.0)*u_texel).rgb * 2.0;
    c += texture(u_tex, v_uv).rgb * 4.0;
    c += texture(u_tex, v_uv + vec2(-1.0,-1.0)*u_texel).rgb;
    c += texture(u_tex, v_uv + vec2( 1.0,-1.0)*u_texel).rgb;
    c += texture(u_tex, v_uv + vec2(-1.0, 1.0)*u_texel).rgb;
    c += texture(u_tex, v_uv + vec2( 1.0, 1.0)*u_texel).rgb;
    outColor = vec4(c/16.0, 1.0);
  }`;
  R.prog.up = prog(`#version 300 es
  precision highp float;
  layout(location=0) in vec2 a_pos; out vec2 v_uv;
  void main(){ v_uv=a_pos*0.5+0.5; gl_Position=vec4(a_pos,1.0,1.0); }`, UP_FS, 'up');

  const GOD_FS = `#version 300 es
  precision highp float;
  in vec2 v_uv;
  uniform sampler2D u_depth; uniform mat4 u_invVP; uniform vec3 u_camPos; uniform vec3 u_sunDir;
  uniform vec2 u_sunUV; uniform float u_day; uniform vec2 u_res; uniform vec2 u_active; uniform vec2 u_uvScale;
  out vec4 outColor;
  void main(){
    vec2 auv = gl_FragCoord.xy/u_active;
    vec2 ndc = auv*2.0-1.0;
    vec4 p = u_invVP*vec4(ndc,1.0,1.0);
    vec3 rd = normalize(p.xyz/p.w - u_camPos);
    float d = texture(u_depth, auv*u_uvScale).r;
    float skyMask = step(0.99995, d) * u_day;
    float s = pow(max(dot(rd, u_sunDir),0.0), 5.0);
    outColor = vec4(vec3(s*skyMask), 1.0);
  }`;
  R.prog.god = prog(`#version 300 es
  precision highp float;
  layout(location=0) in vec2 a_pos; out vec2 v_uv;
  void main(){ v_uv=a_pos*0.5+0.5; gl_Position=vec4(a_pos,1.0,1.0); }`, GOD_FS, 'god');

  const GODBLUR_FS = `#version 300 es
  precision highp float;
  in vec2 v_uv; uniform sampler2D u_tex; uniform vec2 u_sunUV; uniform float u_density;
  out vec4 outColor;
  void main(){
    vec3 sum = vec3(0.0); float wsum = 0.0;
    vec2 dir = (u_sunUV - v_uv);
    for(int i=0;i<24;i++){
      float t = float(i)/24.0;
      vec2 uv = v_uv + dir*t*u_density;
      float w = (1.0-t)*0.8+0.2;
      sum += texture(u_tex, uv).rgb*w; wsum += w;
    }
    outColor = vec4(sum/wsum, 1.0);
  }`;
  R.prog.godblur = prog(`#version 300 es
  precision highp float;
  layout(location=0) in vec2 a_pos; out vec2 v_uv;
  void main(){ v_uv=a_pos*0.5+0.5; gl_Position=vec4(a_pos,1.0,1.0); }`, GODBLUR_FS, 'godblur');

  const POST_FS = `#version 300 es
  precision highp float;
  in vec2 v_uv;
  uniform sampler2D u_scene; uniform sampler2D u_ao; uniform sampler2D u_bloom; uniform sampler2D u_god;
  uniform sampler2D u_depth;
  uniform float u_aoAmt; uniform float u_bloomAmt; uniform float u_godAmt; uniform float u_exposure;
  uniform float u_underwater; uniform float u_time; uniform vec2 u_sunUV; uniform vec2 u_res;
  uniform float u_quality; uniform vec2 u_uvScale; uniform vec2 u_texel;
  out vec4 outColor;
  ${COMMON}
  vec3 aces(vec3 x){
    float a=2.51,b=0.03,c=2.43,d=0.59,e=0.14;
    return clamp((x*(a*x+b))/(x*(c*x+d)+e), 0.0, 1.0);
  }
  vec3 tonemap(vec3 c){
    /* exposure -> ACES, no extra contrast/saturation push afterwards: the
       previous 1.16 saturation + 1.07 contrast drove the midtones up and blew
       pale surfaces (sand, wool, stone) to flat white */
    vec3 t=aces(c);
    float l=dot(t, vec3(0.2126,0.7152,0.0722));
    t=mix(vec3(l), t, 1.04);                     /* very slight saturation */
    t+=vec3(0.004,0.002,-0.003);                 /* tiny warm tint */
    return clamp(t,0.0,1.0);
  }
  void main(){
    vec2 uv = v_uv;
    vec2 suv = uv*u_uvScale;
    float ca = 0.00012 + length(uv-0.5)*0.00022;
    vec3 col;
    col.r = texture(u_scene, suv + vec2(ca,0.0)*u_uvScale).r;
    col.g = texture(u_scene, suv).g;
    col.b = texture(u_scene, suv - vec2(ca,0.0)*u_uvScale).b;
    float ao = texture(u_ao, suv).r;
    float sceneMask = step(texture(u_depth, suv).r, 0.99995);
    col *= mix(1.0, mix(1.0, ao, u_aoAmt), sceneMask);
    vec3 bloom = texture(u_bloom, suv).rgb;
    vec3 god = texture(u_god, suv).rgb;
    col += bloom*u_bloomAmt;
    col += god*u_godAmt;
    col *= u_exposure;
    col = tonemap(col);
    float vig = smoothstep(1.18, 0.30, length((uv-0.5)*vec2(1.0,0.9)));
    col *= mix(0.95, 1.0, vig);
    if(u_underwater > 0.5){
      col = mix(col, vec3(0.05,0.22,0.32), 0.35);
      col *= 1.0 - 0.12*sin(u_time*2.0);
    }
    /* ordered-ish dither removes the 8-bit gradient banding of sky/fog */
    float d = (hash12(gl_FragCoord.xy*1.7)-0.5)/255.0;
    col += vec3(d);
    outColor = vec4(col, 1.0);
  }`;
  R.prog.post = prog(`#version 300 es
  precision highp float;
  layout(location=0) in vec2 a_pos; out vec2 v_uv;
  void main(){ v_uv=a_pos*0.5+0.5; gl_Position=vec4(a_pos,1.0,1.0); }`, POST_FS.replace('fogMask(uv)','0.0'), 'post');

  const FXAA_FS = `#version 300 es
  precision highp float;
  in vec2 v_uv; uniform sampler2D u_tex; uniform vec2 u_texel;
  out vec4 outColor;
  void main(){
    vec3 rgbNW = texture(u_tex, v_uv + vec2(-1.0,-1.0)*u_texel).rgb;
    vec3 rgbNE = texture(u_tex, v_uv + vec2( 1.0,-1.0)*u_texel).rgb;
    vec3 rgbSW = texture(u_tex, v_uv + vec2(-1.0, 1.0)*u_texel).rgb;
    vec3 rgbSE = texture(u_tex, v_uv + vec2( 1.0, 1.0)*u_texel).rgb;
    vec3 rgbM  = texture(u_tex, v_uv).rgb;
    vec3 lw = vec3(0.299,0.587,0.114);
    float lNW=dot(rgbNW,lw), lNE=dot(rgbNE,lw), lSW=dot(rgbSW,lw), lSE=dot(rgbSE,lw), lM=dot(rgbM,lw);
    float lMin=min(lM,min(min(lNW,lNE),min(lSW,lSE)));
    float lMax=max(lM,max(max(lNW,lNE),max(lSW,lSE)));
    vec2 dir = vec2(-((lNW+lNE)-(lSW+lSE)), ((lNW+lSW)-(lNE+lSE)));
    float dirRed = min(abs(dir.x), abs(dir.y))*0.5 + 0.001;
    dir = clamp(dir/dirRed, -8.0, 8.0)*u_texel;
    vec3 rgbA = 0.5*(texture(u_tex, v_uv + dir*0.5).rgb + texture(u_tex, v_uv - dir*0.5).rgb);
    vec3 rgbB = rgbA*0.5 + 0.25*(texture(u_tex, v_uv + dir*1.5).rgb + texture(u_tex, v_uv - dir*1.5).rgb);
    float lB = dot(rgbB, lw);
    vec3 res = (lB < lMin || lB > lMax) ? rgbA : rgbB;
    /* mild unsharp mask: recovers crispness lost when the frame is upscaled
       from the dynamic-resolution buffer */
    vec3 low = (rgbNW+rgbNE+rgbSW+rgbSE)*0.25;
    res = clamp(res + (res-low)*0.16, 0.0, 1.0);
    outColor = vec4(res, 1.0);
  }`;
  R.prog.fxaa = prog(`#version 300 es
  precision highp float;
  layout(location=0) in vec2 a_pos; out vec2 v_uv;
  void main(){ v_uv=a_pos*0.5+0.5; gl_Position=vec4(a_pos,1.0,1.0); }`, FXAA_FS, 'fxaa');
}

function buildTextures(){
  const gl=R.gl;
  /* the CPU-side copies are released after upload, so a rebuild has to
     regenerate them before they can be re-uploaded */
  if(!TJ.albedo || !TJ.normal || !TJ.mat) TJ.genAll();
  function flipRows(src){
    const n=TJ.layerCount, out=new Uint8Array(src.length);
    for(let l=0;l<n;l++){
      const base=l*64*64*4;
      for(let y=0;y<64;y++){
        const s=base+y*64*4, d=base+(63-y)*64*4;
        out.set(src.subarray(s,s+256), d);
      }
    }
    return out;
  }
  function arrayTex(data){
    const t=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY,t);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY,0,gl.RGBA8,64,64,TJ.layerCount,0,gl.RGBA,gl.UNSIGNED_BYTE,data);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    /* Point magnification keeps the hand-authored 64px pixel art crisp; a
       linear stretch turned every block into a soft watercolour smear. */
    gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_S,gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_T,gl.REPEAT);
    const ext=gl.getExtension('EXT_texture_filter_anisotropic');
    if(ext) gl.texParameterf(gl.TEXTURE_2D_ARRAY,ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    return t;
  }
  R.texAtlas=arrayTex(flipRows(TJ.albedo));
  R.texNormal=arrayTex(flipRows(TJ.normal));
  /* material LUT: one texel per tile (r=roughness, g=metalness) */
  const n=TJ.layerCount, mat=TJ.mat;
  const mt=gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,mt);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,n,1,0,gl.RGBA,gl.UNSIGNED_BYTE,mat);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  if(R.texRough) gl.deleteTexture(R.texRough);
  R.texRough=mt;
  R.tileCount=n;
  /* the CPU-side copies are only needed to (re)build the GPU textures */
  TJ.albedo=null; TJ.normal=null; TJ.mat=null; TJ.height=null;
}

function makeFBO(w,h,fmt,depth){
  const gl=R.gl;
  const fb={w,h,fbo:gl.createFramebuffer(),color:null,depth:null};
  gl.bindFramebuffer(gl.FRAMEBUFFER,fb.fbo);
  if(fmt){
    const c=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,c);
    gl.texImage2D(gl.TEXTURE_2D,0,R.isHDR&&fmt!=='rgba'?gl.RGBA16F:gl.RGBA8,w,h,0,gl.RGBA,R.HALF_FLOAT_or_TYPE&&fmt!=='rgba'?R.HALF_FLOAT_or_TYPE:gl.UNSIGNED_BYTE,null);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,c,0);
    fb.color=c;
  }
  if(depth){
    const d=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,d);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,w,h,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,d,0);
    fb.depth=d;
  }
  const st=gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if(st!==gl.FRAMEBUFFER_COMPLETE) SC.log('FBO incomplete '+st+' at '+w+'x'+h);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  return fb;
}

function makeShadowFBO(size){
  const gl=R.gl;
  const fb={size, fbo:gl.createFramebuffer()};
  fb.depth=gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,fb.depth);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,size,size,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER,fb.fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,fb.depth,0);
  const status=gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  if(status!==gl.FRAMEBUFFER_COMPLETE) SC.log('shadow fbo incomplete '+status);
  return fb;
}

R.init = function(canvas){
  R.canvas=canvas;
  const opts={alpha:false, antialias:false, depth:true, stencil:false, powerPreference:'high-performance', preserveDrawingBuffer:false, desynchronized:true};
  let gl=null;
  try{ gl=canvas.getContext('webgl2',opts); }catch(e){}
  if(!gl){ SC.log('WebGL2 不可用'); return false; }
  R.gl=gl;
  R.mobile=/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  canvas.addEventListener('webglcontextlost', (e)=>{ e.preventDefault(); SC.log('WebGL context lost'); }, false);
  canvas.addEventListener('webglcontextrestored', ()=>{ location.reload(); }, false);
  R.isHDR=!!gl.getExtension('EXT_color_buffer_float') && !!gl.getExtension('OES_texture_float_linear');
  R.HALF_FLOAT_or_TYPE = R.isHDR ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
  buildPrograms();
  const quad=new Float32Array([-1,-1, 3,-1, -1,3]);
  R.quadVAO=gl.createVertexArray();
  gl.bindVertexArray(R.quadVAO);
  const qb=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,qb);
  gl.bufferData(gl.ARRAY_BUFFER,quad,gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
  gl.bindVertexArray(null);
  R.cube = makeCubeVAO();
  R.lines = makeLineCube();
  R.particleVB = {buf:gl.createBuffer(), vao:gl.createVertexArray(), cap:0, data:null};
  gl.bindVertexArray(R.particleVB.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,R.particleVB.buf);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0,3,gl.FLOAT,false,36,0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1,2,gl.FLOAT,false,36,12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2,4,gl.FLOAT,false,36,20);
  gl.bindVertexArray(null);
  buildTextures();
  R.dummy=gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,R.dummy);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  R.dummyDepth=gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,R.dummyDepth);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,1,1,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  R.ready=true;
  return true;
};

function makeCubeVAO(){
  const gl=R.gl;
  const faces=[
    {n:[1,0,0], v:[[1,0,1],[1,0,0],[1,1,0],[1,1,1]], uv:[[0,0],[1,0],[1,1],[0,1]]},
    {n:[-1,0,0], v:[[0,0,0],[0,0,1],[0,1,1],[0,1,0]], uv:[[0,0],[1,0],[1,1],[0,1]]},
    {n:[0,1,0], v:[[0,1,1],[1,1,1],[1,1,0],[0,1,0]], uv:[[0,0],[1,0],[1,1],[0,1]]},
    {n:[0,-1,0], v:[[0,0,0],[1,0,0],[1,0,1],[0,0,1]], uv:[[0,0],[1,0],[1,1],[0,1]]},
    {n:[0,0,1], v:[[0,0,1],[1,0,1],[1,1,1],[0,1,1]], uv:[[0,0],[1,0],[1,1],[0,1]]},
    {n:[0,0,-1], v:[[1,0,0],[0,0,0],[0,1,0],[1,1,0]], uv:[[0,0],[1,0],[1,1],[0,1]]}
  ];
  const verts=[];
  const inds=[];
  let vi=0;
  for(let fi=0; fi<6; fi++){
    const f=faces[fi];
    for(let k=0;k<4;k++){ verts.push(f.v[k][0],f.v[k][1],f.v[k][2], f.n[0],f.n[1],f.n[2], f.uv[k][0],f.uv[k][1], fi); }
    inds.push(vi,vi+1,vi+2, vi,vi+2,vi+3); vi+=4;
  }
  const vao=gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vb=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,vb);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(verts),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0,3,gl.FLOAT,false,36,0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1,3,gl.FLOAT,false,36,12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2,2,gl.FLOAT,false,36,24);
  gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3,1,gl.FLOAT,false,36,32);
  const ib=gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(inds),gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return {vao, vbo:vb, ibo:ib, count:inds.length};
}
/* one shared scratch buffer: uniform4fv copies immediately, so reusing it
   removes a Float32Array allocation per body part per mob per frame */
const _patchBuf=new Float32Array(24);
function setPatches(p, patches){
  const a=_patchBuf;
  for(let i=0;i<6;i++){
    const r=patches[i]||patches[0];
    a[i*4]=r[0]; a[i*4+1]=r[1]; a[i*4+2]=r[2]; a[i*4+3]=r[3];
  }
  R.gl.uniform4fv(uni(p,'u_patches[0]'), a);
}
R.uni=uni;
R.setPatches=setPatches;
R.setEntitySkin=function(p, skin, light){
  const gl=R.gl;
  gl.uniform1f(uni(p,'u_tile'), TJ.layer[skin]!==undefined?TJ.layer[skin]:TJ.layer['missing']);
  gl.uniform4f(uni(p,'u_color'),1,1,1,1);
  gl.uniform1f(uni(p,'u_flags'),0);
  gl.uniform1f(uni(p,'u_light'), light!==undefined?light:1);
};

function makeLineCube(){
  const gl=R.gl;
  const e=[[0,0,0],[1,0,0],[0,0,0],[0,0,1],[1,0,0],[1,0,1],[0,0,1],[1,0,1],
    [0,1,0],[1,1,0],[0,1,0],[0,1,1],[1,1,0],[1,1,1],[0,1,1],[1,1,1],
    [0,0,0],[0,1,0],[1,0,0],[1,1,0],[0,0,1],[0,1,1],[1,0,1],[1,1,1]];
  const arr=new Float32Array(e.length*3);
  e.forEach((p,i)=>{arr[i*3]=p[0];arr[i*3+1]=p[1];arr[i*3+2]=p[2];});
  const vao=gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vb=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,vb);
  gl.bufferData(gl.ARRAY_BUFFER,arr,gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);
  gl.bindVertexArray(null);
  return {vao, vbo:vb, count:e.length};
}

R.applySettings = function(){
  const s=SC.settings;
  let q = s.quality|0;
  if(R.mobile && q>1) q=1;
  R.quality=q;
  const Q=QUAL[q];
  R.shadowOn = (Q.shadow && s.shadow)?1:0;
  R.shadowSize = Q.shadowSize;
  R.cascades = Q.cascades;
  R.ssaoOn = s.post && Q.ssao;
  R.bloomOn = s.post && Q.bloom;
  R.godOn = s.godray && Q.godray && s.post;
  R.pomOn = s.pom && Q.pom;
  R.scaleMul = (s.scale||100)/100;
  R.fxaaOn = Q.fxaa!==undefined?Q.fxaa:1;
  R.waterRefl = Q.water!==undefined?Q.water:1;
  R.particles = Q.particles;
  R.maxDist = (s.render||8)*16;
  R.split0 = Math.min(64, Math.max(30, R.maxDist*0.5));
  R.shadowRange = Math.max(80, R.maxDist*1.15);
};
R.applySettings();

/* ---------------------------------------------------------------
   Dynamic resolution without reallocation:
   every scene target is allocated once at canvas resolution and the
   active frame is rendered into a sub-viewport, so the adaptive
   scaler never triggers a texture/shadow-map rebuild (no hitches).
   --------------------------------------------------------------- */
R.resize = function(){
  const gl=R.gl;
  /* The scene is rendered below native resolution anyway (dynamic resolution),
     so capping the device-pixel-ratio per quality tier costs nothing visible
     on a HiDPI panel but removes up to ~44% of the shaded pixels. */
  const qDpr = (QUAL[R.quality] && QUAL[R.quality].dpr) || 1.5;
  const maxDpr = R.mobile ? Math.min(1.25, qDpr) : qDpr;
  const dpr = Math.min(window.devicePixelRatio||1, maxDpr);
  const cw = Math.floor(R.canvas.clientWidth*dpr) || window.innerWidth;
  const ch = Math.floor(R.canvas.clientHeight*dpr) || window.innerHeight;
  if(R.canvas.width!==cw) R.canvas.width=cw;
  if(R.canvas.height!==ch) R.canvas.height=ch;
  const qScale = QUAL[R.quality].scale;
  const scale = Math.min(1, qScale * (R.scaleMul||1));
  const w = Math.max(2, Math.round(cw*scale));
  const h = Math.max(2, Math.round(ch*scale));
  R.w=w; R.h=h; R.cw=cw; R.ch=ch; R.aspect=cw/ch;
  R.cssW=R.canvas.clientWidth|0; R.cssH=R.canvas.clientHeight|0;
  R.uvScale[0]=w/cw; R.uvScale[1]=h/ch;
  const needAlloc = (!R.sceneFBO) || R.allocW!==cw || R.allocH!==ch;
  const flags = (R.bloomOn?1:0)|(R.ssaoOn?2:0)|(R.godOn?4:0);
  const flagChange = R.allocFlags!==flags;
  const needShadow = R.shadowOn && ((R.shadowFBO||[]).length!==R.cascades ||
                     (R.shadowFBO[0] && R.shadowFBO[0].size!==R.shadowSize));
  if(!needAlloc && !needShadow && !flagChange) return;
  R.allocFlags=flags;
  const alloc = needAlloc || flagChange;
  const aw = alloc?cw:R.allocW, ah = alloc?ch:R.allocH;
  R.allocW=aw; R.allocH=ah;
  function drop(f){ if(f){ gl.deleteFramebuffer(f.fbo); if(f.color)gl.deleteTexture(f.color); if(f.depth)gl.deleteTexture(f.depth);} }
  if(alloc){
    drop(R.sceneFBO); drop(R.copyFBO); drop(R.ssaoFBO); drop(R.ssaoBlurFBO);
    drop(R.godFBO); drop(R.godBlurFBO); drop(R.ldrFBO);
    if(R.bloomFBO) for(const b of R.bloomFBO) drop(b);
    R.sceneFBO=makeFBO(aw,ah,true,true);
    R.copyFBO=makeFBO(aw,ah,true,true);
    R.ldrFBO=makeFBO(aw,ah,true,false);
    R.bloomFBO=[];
    if(R.bloomOn){
      const levels=R.quality>=2?4:3;
      for(let i=0;i<levels;i++) R.bloomFBO.push(makeFBO(Math.max(2,aw>>(i+1)),Math.max(2,ah>>(i+1)),true,false));
    }
    if(R.ssaoOn){ R.ssaoFBO=makeFBO(Math.max(2,aw>>1),Math.max(2,ah>>1),true,false); R.ssaoBlurFBO=makeFBO(Math.max(2,aw>>1),Math.max(2,ah>>1),true,false); }
    else { R.ssaoFBO=null; R.ssaoBlurFBO=null; }
    if(R.godOn){ R.godFBO=makeFBO(Math.max(2,aw>>2),Math.max(2,ah>>2),true,false); R.godBlurFBO=makeFBO(Math.max(2,aw>>2),Math.max(2,ah>>2),true,false); }
    else { R.godFBO=null; R.godBlurFBO=null; }
  }
  if(R.shadowOn && needShadow){
    if(R.shadowFBO) for(const s of R.shadowFBO){ gl.deleteFramebuffer(s.fbo); gl.deleteTexture(s.depth); }
    R.shadowFBO=[];
    for(let i=0;i<R.cascades;i++) R.shadowFBO.push(makeShadowFBO(R.shadowSize));
  } else if(!R.shadowOn && R.shadowFBO){
    for(const s of R.shadowFBO){ gl.deleteFramebuffer(s.fbo); gl.deleteTexture(s.depth); }
    R.shadowFBO=null;
  }
};
/* The canvas CSS box can change without a window resize (HUD toggles, mobile
   browser chrome, orientation).  Layout changes used to leave the drawing
   buffer at the old size, so the whole frame was silently upscaled and blurred. */
R.syncSize = function(){
  if(!R.canvas) return;
  const cw=R.canvas.clientWidth|0, ch=R.canvas.clientHeight|0;
  if(!cw||!ch) return;
  if(cw!==R.cssW || ch!==R.cssH) R.resize();
};
R.rebuildTextures = function(){ buildTextures(); };
R.freeSection = function(cx,cz){
  const gl=R.gl;
  for(let s=0;s<4;s++){
    const k=cx+','+s+','+cz;
    const sec=R.sections.get(k);
    if(sec){
      gl.deleteVertexArray(sec.vaoO); gl.deleteBuffer(sec.vboO); gl.deleteBuffer(sec.iboO);
      if(sec.vaoW){ gl.deleteVertexArray(sec.vaoW); gl.deleteBuffer(sec.vboW); gl.deleteBuffer(sec.iboW); }
      R.sections.delete(k);
    }
  }
};
R.uploadSection = function(cx,cz,sy,mesh){
  const gl=R.gl;
  const k=cx+','+sy+','+cz;
  R.freeSectionKey(k);
  if(!mesh || mesh.empty) return;
  function make(part){
    if(!part || part.len===0) return null;
    const vao=gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,vbo);
    gl.bufferData(gl.ARRAY_BUFFER, part.data.subarray(0,part.len), gl.STATIC_DRAW);
    const stride=20;
    gl.enableVertexAttribArray(0); gl.vertexAttribIPointer(0,3,gl.UNSIGNED_SHORT,stride,0);
    gl.enableVertexAttribArray(2); gl.vertexAttribIPointer(2,1,gl.UNSIGNED_SHORT,stride,6);
    gl.enableVertexAttribArray(1); gl.vertexAttribIPointer(1,1,gl.UNSIGNED_BYTE,stride,8);
    gl.enableVertexAttribArray(3); gl.vertexAttribIPointer(3,2,gl.UNSIGNED_BYTE,stride,9);
    gl.enableVertexAttribArray(4); gl.vertexAttribIPointer(4,4,gl.UNSIGNED_BYTE,stride,11);
    gl.enableVertexAttribArray(5); gl.vertexAttribIPointer(5,4,gl.UNSIGNED_BYTE,stride,15);
    const ibo=gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, part.inds.subarray(0,part.icount), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return {vao,vbo,ibo,count:part.icount};
  }
  const o=make(mesh.opaque), w=make(mesh.water);
  if(!o&&!w) return;
  R.sections.set(k,{cx,cx2:cx, sy, cz, vaoO:o?o.vao:null, vboO:o?o.vbo:null, iboO:o?o.ibo:null, countO:o?o.count:0,
    vaoW:w?w.vao:null, vboW:w?w.vbo:null, iboW:w?w.ibo:null, countW:w?w.count:0});
  R.mem += (mesh.opaque?mesh.opaque.len:0)+(mesh.water?mesh.water.len:0);
};
R.freeSectionKey = function(k){
  const gl=R.gl;
  const sec=R.sections.get(k);
  if(!sec) return;
  gl.deleteVertexArray(sec.vaoO); gl.deleteBuffer(sec.vboO); gl.deleteBuffer(sec.iboO);
  if(sec.vaoW){ gl.deleteVertexArray(sec.vaoW); gl.deleteBuffer(sec.vboW); gl.deleteBuffer(sec.iboW); }
  R.sections.delete(k);
};

function uni(p,name){
  if(p.u[name]===undefined) p.u[name]=R.gl.getUniformLocation(p.p,name);
  return p.u[name];
}
function u1f(p,n,v){ R.gl.uniform1f(uni(p,n),v); }
function u1i(p,n,v){ R.gl.uniform1i(uni(p,n),v); }
function u2f(p,n,a,b){ R.gl.uniform2f(uni(p,n),a,b); }
function u3f(p,n,a,b,c){ R.gl.uniform3f(uni(p,n),a,b,c); }
function u4f(p,n,a,b,c,d){ R.gl.uniform4f(uni(p,n),a,b,c,d); }
function um4(p,n,m){ R.gl.uniformMatrix4fv(uni(p,n),false,m); }
function bindTex(p,n,tex,unit){
  const gl=R.gl;
  gl.activeTexture(gl.TEXTURE0+unit);
  gl.bindTexture(gl.TEXTURE_2D,tex);
  gl.uniform1i(uni(p,n),unit);
}
function bindArr(p,n,tex,unit){
  const gl=R.gl;
  gl.activeTexture(gl.TEXTURE0+unit);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY,tex);
  gl.uniform1i(uni(p,n),unit);
}

function bindShadowUniforms(p){
  const s0=(R.shadowFBO&&R.shadowFBO[0])?R.shadowFBO[0].depth:R.dummyDepth;
  const s1=(R.shadowFBO&&R.shadowFBO[1])?R.shadowFBO[1].depth:s0;
  bindTex(p,'u_shadow0',s0,4);
  bindTex(p,'u_shadow1',s1,5);
  if(R.shadowVP){
    um4(p,'u_shadowVP0',R.shadowVP[0]);
    um4(p,'u_shadowVP1',R.shadowVP[1]||R.shadowVP[0]);
  }
  u1f(p,'u_shadowSplit',R.split0||46);
  u1f(p,'u_shadowRange',R.shadowRange||170);
  u1f(p,'u_shadowEnable',R.shadowOn?1:0);
  /* two shadow texels of the ortho depth range, independent of the cascade extent */
  if(p.u_shadowBias) u1f(p,'u_shadowBias',0.5/Math.max(256,R.shadowSize));
}

const _v3=[0,0,0], _v3b=[0,0,0];

R.render = function(g){
  const gl=R.gl;
  const world=g.world, player=g.player, cam=g.camera;
  const s=SC.settings;
  R.stats.draws=0; R.stats.verts=0;
  R.frame=(R.frame||0)+1;
  const t=g.time;
  const underwater = player.underwater;
  u1iCount=0;
  gl.viewport(0,0,R.w,R.h);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  gl.cullFace(gl.BACK);
  gl.disable(gl.BLEND);

  if(R.shadowOn && R.shadowFBO){
    const saves = R.shadowFBO.length;
    for(let c=0;c<saves;c++){
      R.renderShadow(world, cam, g, c);
      R.stats.draws=0;
    }
  }
  R.stats.draws=0;

  gl.bindFramebuffer(gl.FRAMEBUFFER, R.sceneFBO.fbo);
  gl.viewport(0,0,R.w,R.h);
  gl.clearColor(0,0,0,1);
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);

  const vis = R.collectVisible(world, cam);
  R.drawTerrain(vis, cam, g, false);
  R.drawEntities(g, cam);
  if(R.drawPlayer) R.drawPlayer(g, cam);

  /* Sky is drawn after the opaque world with a depth test: the expensive cloud
     shading only runs on pixels the terrain did not cover (early-z rejection). */
  gl.depthMask(false);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.useProgram(R.prog.sky.p);
  gl.bindVertexArray(R.quadVAO);
  um4(R.prog.sky,'u_invVP',cam.invVP);
  u3f(R.prog.sky,'u_camPos',cam.pos[0],cam.pos[1],cam.pos[2]);
  u3f(R.prog.sky,'u_sunDir',g.sunDir[0],g.sunDir[1],g.sunDir[2]);
  u1f(R.prog.sky,'u_day',g.day);
  u1f(R.prog.sky,'u_cloudCover',g.cloudCover);
  u1f(R.prog.sky,'u_time',t);
  u1f(R.prog.sky,'u_aspect',R.aspect);
  u1f(R.prog.sky,'u_skyDetail',R.quality>=2?5:3);
  gl.drawArrays(gl.TRIANGLES,0,3);
  gl.depthFunc(gl.LESS);
  gl.depthMask(true);

  gl.bindFramebuffer(gl.READ_FRAMEBUFFER,R.sceneFBO.fbo);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,R.copyFBO.fbo);
  gl.blitFramebuffer(0,0,R.w,R.h, 0,0,R.w,R.h, gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT, gl.NEAREST);
  gl.bindFramebuffer(gl.FRAMEBUFFER,R.sceneFBO.fbo);
  gl.viewport(0,0,R.w,R.h);
  R.drawWater(vis, cam, g);
  R.drawParticles(g, cam, g.particles);
  R.drawBreakOverlay(g, cam);
  R.drawSelection(g, cam);
  if(s.hand) R.drawHeld(g, cam);

  gl.depthMask(false);
  if(R.ssaoOn && R.ssaoFBO){
    /* Always two blur passes. The first is depth+normal aware to keep contact
       shadows crisp across silhouettes; the second is a plain wide gaussian
       that finishes off the residual interleaved-gradient pattern. Previously
       the second pass only ran at quality>=2, which left the low tiers with
       visible SSAO grain. */
    R.passSSAO(cam);
    /* blur only the active sub-viewport (the rest of the allocation is never read) */
    R.passBlur(R.ssaoFBO.color,R.ssaoBlurFBO,Math.max(2,R.w>>1),Math.max(2,R.h>>1),1,cam,1);
    R.passBlur(R.ssaoBlurFBO.color,R.ssaoFBO,Math.max(2,R.w>>1),Math.max(2,R.h>>1),0.0,cam,0);
  }
  if(R.godOn && R.godFBO){
    R.passGod(cam,g);
    R.passGodBlur(cam,g);
  }
  if(R.bloomOn && R.bloomFBO.length){
    R.passBloom();
  }
  R.passPost(cam,g,underwater);
  R.passFXAA();
  gl.depthMask(true);
  gl.bindVertexArray(null);
};

const _visList=[];
const _waterList=[];
R.collectVisible = function(world, cam){
  const list=_visList;
  list.length=0;
  const f=cam.frustum;
  const maxD=R.maxDist;
  const cxp=cam.pos[0], czp=cam.pos[2];
  for(const sec of R.sections.values()){
    const x=sec.cx*16, z=sec.cz*16, y=sec.sy*32;
    const dx=(x+8)-cxp, dz=(z+8)-czp;
    const d2=dx*dx+dz*dz;
    if(d2 > (maxD+24)*(maxD+24)) continue;
    if(!f.boxVisible(x,y,z,x+16,y+32,z+16)) continue;
    sec.d2=d2;
    list.push(sec);
  }
  list.sort((a,b)=>a.d2-b.d2);
  return list;
};

R.bindTerrainUniforms = function(p, g, cam){
  um4(p,'u_vp',cam.vp);
  u3f(p,'u_camPos',cam.pos[0],cam.pos[1],cam.pos[2]);
  u3f(p,'u_sunDir',g.sunDir[0],g.sunDir[1],g.sunDir[2]);
  u3f(p,'u_sunColor',g.sunColor[0],g.sunColor[1],g.sunColor[2]);
  u3f(p,'u_skyAmbient',g.skyAmbient[0],g.skyAmbient[1],g.skyAmbient[2]);
  u3f(p,'u_blockColor',0.85,0.52,0.26);
  u3f(p,'u_fogColor',g.fogColor[0],g.fogColor[1],g.fogColor[2]);
  u3f(p,'u_fogSun',g.sunColor[0]*0.5+0.1,g.sunColor[1]*0.42+0.08,g.sunColor[2]*0.36+0.06);
  u1f(p,'u_fogRange',g.fogRange||64);
  u1f(p,'u_fogStart',g.fogStart||0);
  u1f(p,'u_time',g.time);
  u1f(p,'u_sway',(g.sway===undefined||!isFinite(g.sway))?0.8:g.sway);
  u1f(p,'u_pom',R.pomOn?1:0);
  u1f(p,'u_alphaTest',0.4);
  u1f(p,'u_aoScale',SC.settings.smooth?1:0);
  u1f(p,'u_useNormal',QUAL[R.quality].normalMap?1:0);
  u1f(p,'u_underwater',g.player.underwater?1:0);
  u1f(p,'u_specular',1);
  u3f(p,'u_grassTint',g.grassTint[0],g.grassTint[1],g.grassTint[2]);
  const ft=g.foliageTint||[0.72,1.0,0.62], st=g.spruceTint||[0.62,0.9,0.66];
  u3f(p,'u_foliageTint',ft[0],ft[1],ft[2]);
  u3f(p,'u_spruceTint',st[0],st[1],st[2]);
  bindShadowUniforms(p);
  bindArr(p,'u_atlas',R.texAtlas,0);
  bindArr(p,'u_normals',R.texNormal,1);
  bindTex(p,'u_rough',R.texRough,2);
  u1f(p,'u_tileCount',R.tileCount||1);
};

R.drawTerrain = function(vis, cam, g, shadowPass){
  const gl=R.gl;
  const p=R.prog.terrain;
  gl.useProgram(p.p);
  R.bindTerrainUniforms(p, g, cam);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY,R.texAtlas);
  for(const sec of vis){
    if(!sec.countO) continue;
    u3f(p,'u_chunkOrigin', sec.cx*16, sec.sy*32, sec.cz*16);
    gl.bindVertexArray(sec.vaoO);
    gl.drawElements(gl.TRIANGLES, sec.countO, gl.UNSIGNED_INT, 0);
    R.stats.draws++; R.stats.verts+=sec.countO/3;
  }
};

R.drawWater = function(vis, cam, g){
  const gl=R.gl;
  const p=R.prog.water;
  gl.useProgram(p.p);
  R.bindTerrainUniforms(p, g, cam);
  u1f(p,'u_ssr',R.quality>=2?1:0);
  u2f(p,'u_screenSize',R.w,R.h);
  u2f(p,'u_uvScale',R.uvScale[0],R.uvScale[1]);
  um4(p,'u_invProj',cam.invProj);
  u1f(p,'u_near',cam.near);
  u1f(p,'u_far',cam.far);
  bindTex(p,'u_scene',R.copyFBO.color,3);
  bindTex(p,'u_depth',R.copyFBO.depth,6);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.disable(gl.CULL_FACE);
  const list=_waterList;
  list.length=0;
  for(const s of vis) if(s.countW) list.push(s);
  list.sort((a,b)=>b.d2-a.d2);
  for(const sec of list){
    u3f(p,'u_chunkOrigin', sec.cx*16, sec.sy*32, sec.cz*16);
    gl.bindVertexArray(sec.vaoW);
    gl.drawElements(gl.TRIANGLES, sec.countW, gl.UNSIGNED_INT, 0);
    R.stats.draws++;
  }
  gl.enable(gl.CULL_FACE);
  gl.disable(gl.BLEND);
};

R.renderShadow = function(world, cam, g, cascade){
  const gl=R.gl;
  const fb=R.shadowFBO[cascade];
  if(!fb) return;
  const far = cascade===0 ? R.split0 : R.shadowRange;
  const near = cascade===0 ? 0 : R.split0;
  const cx=cam.pos[0], cy=cam.pos[1], cz=cam.pos[2];
  const dir=cam.dir;
  const mid=near+(far-near)*0.5;
  let center=[cx+dir[0]*mid, cy+dir[1]*mid, cz+dir[2]*mid];
  const extent=(far-near)*0.5*1.18 + 6;
  const sun=g.sunDir;
  const eye=[center[0]+sun[0]*extent*3, center[1]+sun[1]*extent*3, center[2]+sun[2]*extent*3];
  const view=M4.create();
  const up = Math.abs(sun[1])>0.98 ? [0,0,1] : [0,1,0];
  M4.lookAt(view, eye, center, up);
  const proj=M4.create();
  const texel = (extent*2)/(R.shadowSize||1024);
  const t = M4.create();
  M4.identity(t);
  const centerLS=[view[0]*center[0]+view[4]*center[1]+view[8]*center[2]+view[12],
                  view[1]*center[0]+view[5]*center[1]+view[9]*center[2]+view[13]];
  const snapped=[Math.round(centerLS[0]/texel)*texel, Math.round(centerLS[1]/texel)*texel];
  const ox=snapped[0]-centerLS[0], oy=snapped[1]-centerLS[1];
  const wRight=[view[0],view[4],view[8]];
  const wUp=[view[1],view[5],view[9]];
  const shift=[wRight[0]*ox+wUp[0]*oy, wRight[1]*ox+wUp[1]*oy, wRight[2]*ox+wUp[2]*oy];
  const view2=M4.create();
  M4.lookAt(view2, [eye[0]+shift[0], eye[1]+shift[1], eye[2]+shift[2]], [center[0]+shift[0], center[1]+shift[1], center[2]+shift[2]], up);
  M4.ortho(proj,-extent,extent,-extent,extent,0.5,extent*8);
  const vp=M4.create();
  M4.mul(vp, proj, view2);
  R.shadowVP=R.shadowVP||[M4.create(),M4.create()];
  M4.copy(R.shadowVP[cascade], vp);
  R.split0=R.split0||46;
  R.shadowRange=R.shadowRange||170;

  gl.bindFramebuffer(gl.FRAMEBUFFER,fb.fbo);
  gl.viewport(0,0,R.shadowSize,R.shadowSize);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);
  gl.depthMask(true);
  gl.disable(gl.BLEND);
  gl.enable(gl.CULL_FACE);
  gl.cullFace(gl.FRONT);
  const p=R.prog.shadow;
  gl.useProgram(p.p);
  um4(p,'u_vp',vp);
  u1f(p,'u_time',g.time);
  u1f(p,'u_sway',(g.sway===undefined||!isFinite(g.sway))?0.8:g.sway);
  bindArr(p,'u_atlas',R.texAtlas,0);
  const f=new U.Frustum().fromMatrix(vp);
  const maxD=far+16;
  const cxp=cam.pos[0], czp=cam.pos[2];
  const list=[];
  for(const sec of R.sections.values()){
    if(!sec.countO) continue;
    const x=sec.cx*16, z=sec.cz*16, y=sec.sy*32;
    const dx=(x+8)-cxp, dz=(z+8)-czp;
    if(dx*dx+dz*dz > maxD*maxD) continue;
    if(!f.boxVisible(x,y,z,x+16,y+32,z+16)) continue;
    list.push(sec);
  }
  for(const sec of list){
    u3f(p,'u_chunkOrigin', sec.cx*16, sec.sy*32, sec.cz*16);
    gl.bindVertexArray(sec.vaoO);
    gl.drawElements(gl.TRIANGLES, sec.countO, gl.UNSIGNED_INT, 0);
  }
  gl.cullFace(gl.BACK);
};

R.drawEntities = function(g, cam){
  const gl=R.gl;
  const p=R.prog.entity;
  gl.useProgram(p.p);
  um4(p,'u_vp',cam.vp);
  u3f(p,'u_camPos',cam.pos[0],cam.pos[1],cam.pos[2]);
  u3f(p,'u_sunDir',g.sunDir[0],g.sunDir[1],g.sunDir[2]);
  u3f(p,'u_sunColor',g.sunColor[0],g.sunColor[1],g.sunColor[2]);
  u3f(p,'u_skyAmbient',g.skyAmbient[0],g.skyAmbient[1],g.skyAmbient[2]);
  u3f(p,'u_blockColor',0.85,0.52,0.26);
  u3f(p,'u_fogColor',g.fogColor[0],g.fogColor[1],g.fogColor[2]);
  u1f(p,'u_fogRange',g.fogRange||64);
  u1f(p,'u_fogStart',g.fogStart||0);
  u1f(p,'u_shadowEnable',R.shadowOn?1:0);
  bindShadowUniforms(p);
  bindArr(p,'u_atlas',R.texAtlas,0);
  gl.uniform4f(uni(p,'u_color'),1,1,1,1);
  gl.uniform1f(uni(p,'u_flags'),0);
  gl.uniform1f(uni(p,'u_tile'),TJ.layer['missing']);
  gl.bindVertexArray(R.cube.vao);
  for(const ent of g.entities){
    if(ent.remove) continue;
    const d=U.dist(ent.x,ent.y,ent.z, cam.pos[0],cam.pos[1],cam.pos[2]);
    if(d>R.maxDist+16) continue;
    ent.draw(p, g, cam);
  }
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  gl.depthMask(false);
  gl.uniform4f(uni(p,'u_color'),0,0,0,0.5);
  gl.uniform1f(uni(p,'u_flags'),4);
  for(const ent of g.entities){
    if(ent.remove || !ent.drawShadow) continue;
    const d=U.dist(ent.x,ent.y,ent.z, cam.pos[0],cam.pos[1],cam.pos[2]);
    if(d>Math.min(R.maxDist,64)+8) continue;
    ent.drawShadow(p, g);
  }
  gl.depthMask(true);
  gl.disable(gl.BLEND);
};

R.drawMobShadow = function(g){
};

R.drawParticles = function(g, cam, list){
  if(!list || !list.length) return;
  const gl=R.gl;
  /* Six vertices per billboard: drawing four vertices with TRIANGLES made the
     second triangle of every particle borrow two vertices from the NEXT one,
     which is why rain/snow appeared as huge white webs across the screen. */
  const maxV=R.particles*6;
  if(R.particleVB.cap < maxV){
    R.particleVB.cap=maxV;
    R.particleVB.data=new Float32Array(maxV*9);
  }
  const data=R.particleVB.data;
  let n=0;
  const right=cam.right, up=cam.up;
  for(const pt of list){
    if(n+6>maxV) break;
    const s=pt.size, r=pt.rx||0;
    const ax=right[0]*s, ay=right[1]*s, az=right[2]*s;
    const bx=up[0]*s*pt.stretch, by=up[1]*s*pt.stretch, bz=up[2]*s*pt.stretch;
    const cs=Math.cos(r), sn=Math.sin(r);
    const ux=ax*cs - bx*sn, uy=ay*cs - by*sn, uz=az*cs - bz*sn;
    const vx=ax*sn + bx*cs, vy=ay*sn + by*cs, vz=az*sn + bz*cs;
    const px=pt.x, py=pt.y, pz=pt.z;
    const o=n*9;
    const set=(i, sx,sy, su,sv)=>{
      const b=o+i*9;
      data[b]=px+ux*sx+vx*sy; data[b+1]=py+uy*sx+vy*sy; data[b+2]=pz+uz*sx+vz*sy;
      data[b+3]=su; data[b+4]=sv;
      data[b+5]=pt.cr; data[b+6]=pt.cg; data[b+7]=pt.cb; data[b+8]=pt.a;
    };
    set(0,-1,-1,0,1); set(1,1,-1,1,1); set(2,1,1,1,0);
    set(3,-1,-1,0,1); set(4,1,1,1,0); set(5,-1,1,0,0);
    n+=6;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER,R.particleVB.buf);
  gl.bufferData(gl.ARRAY_BUFFER,data.subarray(0,n*9),gl.DYNAMIC_DRAW);
  const p=R.prog.particle;
  gl.useProgram(p.p);
  um4(p,'u_vp',cam.vp);
  u3f(p,'u_fogColor',g.fogColor[0],g.fogColor[1],g.fogColor[2]);
  u3f(p,'u_camPos',cam.pos[0],cam.pos[1],cam.pos[2]);
  u1f(p,'u_fogRange',g.fogRange||64);
  u1f(p,'u_fogStart',g.fogStart||0);
  bindArr(p,'u_atlas',R.texAtlas,0);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  gl.depthMask(false);
  gl.disable(gl.CULL_FACE);
  gl.bindVertexArray(R.particleVB.vao);
  let i=0;
  while(i<list.length){
    const tile=list[i].tile;
    let j=i;
    while(j<list.length && list[j].tile===tile) j++;
    const count=j-i;
    u1f(p,'u_tile',tile);
    gl.drawArrays(gl.TRIANGLES, i*6, count*6);
    i=j;
  }
  gl.enable(gl.CULL_FACE);
  gl.depthMask(true);
  gl.disable(gl.BLEND);
};

R.drawSelection = function(g, cam){
  const sel=g.target;
  if(!sel) return;
  /* Plants, torches and liquids have no collision box: outlining them (and
     especially the face-fill highlight) produced a translucent sheet floating
     over the grass.  SC2 only ever frames solid blocks. */
  const sdef=B.defs[sel.id];
  if(!sdef || !sdef.solid || sdef.liquid) return;
  const gl=R.gl;
  const p=R.prog.line;
  gl.useProgram(p.p);
  um4(p,'u_vp',cam.vp);
  const model=M4.fromRotationTranslation(M4.create(), sel.x-0.004, sel.y-0.004, sel.z-0.004, 0,0,0, 1.008);
  um4(p,'u_model',model);
  gl.bindVertexArray(R.lines.vao);
  gl.disable(gl.CULL_FACE);
  gl.depthMask(false);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  gl.disableVertexAttribArray(1);
  gl.vertexAttrib4f(1,0,0,0,0.6);
  gl.drawArrays(gl.LINES,0,R.lines.count);
  gl.depthMask(true);
  gl.disable(gl.BLEND);
  gl.enable(gl.CULL_FACE);
};

R.drawBreakOverlay = function(g, cam){
  const b=g.breaking;
  if(!b) return;
  const gl=R.gl;
  const p=R.prog.entity;
  const stage=Math.min(7, Math.floor(b.progress*8));
  gl.useProgram(p.p);
  um4(p,'u_vp',cam.vp);
  u3f(p,'u_camPos',cam.pos[0],cam.pos[1],cam.pos[2]);
  u3f(p,'u_sunDir',g.sunDir[0],g.sunDir[1],g.sunDir[2]);
  u3f(p,'u_sunColor',0,0,0);
  u3f(p,'u_skyAmbient',1,1,1);
  u3f(p,'u_blockColor',0,0,0);
  u3f(p,'u_fogColor',0,0,0);
  u1f(p,'u_fogRange',1e9);
  u1f(p,'u_light',1);
  u1f(p,'u_shadowEnable',0);
  u1f(p,'u_flags',4);
  u4f(p,'u_color',1,1,1,0.85);
  u1f(p,'u_tile',TJ.layer['crack'+stage]);
  setPatches(p,[[0,0,1,1]]);
  bindArr(p,'u_atlas',R.texAtlas,0);
  bindShadowUniforms(p);
  const scale=[1,1,1];
  const off=[0,0,0];
  const box=B.boxes[b.id]&&B.boxes[b.id][0];
  if(box){
    scale[0]=box[3]-box[0]; scale[1]=box[4]-box[1]; scale[2]=box[5]-box[2];
    off[0]=box[0]; off[1]=box[1]; off[2]=box[2];
  }
  const m=M4.create();
  M4.fromRotationTranslation(m, 0,0,0, 0,0,0, 1);
  m[0]=scale[0]*1.006; m[5]=scale[1]*1.006; m[10]=scale[2]*1.006;
  m[12]=b.x+off[0]; m[13]=b.y+off[1]; m[14]=b.z+off[2];
  um4(p,'u_model',m);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  gl.depthMask(false);
  gl.bindVertexArray(R.cube.vao);
  gl.drawElements(gl.TRIANGLES,R.cube.count,gl.UNSIGNED_SHORT,0);
  gl.depthMask(true);
  gl.disable(gl.BLEND);
};

/* ---- first person arm ---------------------------------------------------
   SC2 always shows the right arm, even with an empty hand.  The arm is two
   boxes (sleeve + forearm) laid along a segment in camera space, plus a hand
   box; the picked-up item sits at the palm. */
const _hbA=M4.create(), _hbB=M4.create(), _hbC=M4.create();
function _boxAt(out, camM, x,y,z, sx,sy,sz, rx,ry,rz){
  M4.fromRotationTranslation(_hbA, x,y,z, rx,ry,rz, 1);
  M4.identity(_hbB);
  _hbB[0]=sx; _hbB[5]=sy; _hbB[10]=sz;
  _hbB[12]=-sx*0.5; _hbB[13]=-sy*0.5; _hbB[14]=-sz*0.5;
  M4.mul(_hbA,_hbA,_hbB);
  return M4.mul(out, camM, _hbA);
}
function _boxSeg(out, camM, a, b, thick){
  const dx=b[0]-a[0], dy=b[1]-a[1], dz=b[2]-a[2];
  const len=Math.hypot(dx,dy,dz)||1e-4;
  let zx=dx/len, zy=dy/len, zz=dz/len;
  /* x = normalize(up × z); when the limb is vertical fall back to +x */
  let xx=1*zz-0*zy, xy=0*zx-0*zz, xz=0*zy-1*zx;
  let xl=Math.hypot(xx,xy,xz);
  if(xl<0.1){ xx=1; xy=0; xz=0; xl=1; }
  xx/=xl; xy/=xl; xz/=xl;
  const yx=zy*xz-zz*xy, yy=zz*xx-zx*xz, yz=zx*xy-zy*xx;
  M4.identity(_hbA);
  _hbA[0]=xx*thick; _hbA[1]=xy*thick; _hbA[2]=xz*thick;
  _hbA[4]=yx*thick; _hbA[5]=yy*thick; _hbA[6]=yz*thick;
  _hbA[8]=zx*len;   _hbA[9]=zy*len;   _hbA[10]=zz*len;
  const mx=(a[0]+b[0])*0.5, my=(a[1]+b[1])*0.5, mz=(a[2]+b[2])*0.5;
  _hbA[12]=mx-(_hbA[0]+_hbA[4]+_hbA[8])*0.5;
  _hbA[13]=my-(_hbA[1]+_hbA[5]+_hbA[9])*0.5;
  _hbA[14]=mz-(_hbA[2]+_hbA[6]+_hbA[10])*0.5;
  return M4.mul(out, camM, _hbA);
}
R._boxAt=_boxAt; R._boxSeg=_boxSeg;

R.drawHeld = function(g, cam){
  const gl=R.gl;
  const item=g.heldItem;
  /* third person already draws the full body: a first-person arm there would
     float in front of the camera */
  if(g.camMode) return;
  const p=R.prog.entity;
  gl.useProgram(p.p);
  um4(p,'u_vp',cam.vp);
  u3f(p,'u_camPos',cam.pos[0],cam.pos[1],cam.pos[2]);
  u3f(p,'u_sunDir',g.sunDir[0],g.sunDir[1],g.sunDir[2]);
  u3f(p,'u_sunColor',0.6,0.6,0.62);
  u3f(p,'u_skyAmbient',0.75,0.78,0.85);
  u3f(p,'u_blockColor',0.5,0.4,0.26);
  u3f(p,'u_fogColor',g.fogColor[0],g.fogColor[1],g.fogColor[2]);
  u1f(p,'u_fogRange',1e9);
  u1f(p,'u_light',g.player.heldLight);
  u1f(p,'u_flags',2);
  u4f(p,'u_color',1,1,1,1);
  bindArr(p,'u_atlas',R.texAtlas,0);
  bindShadowUniforms(p);
  u1f(p,'u_shadowEnable',0);
  const swing=g.swing||0;
  const sw=Math.sin(swing*Math.PI);
  const bobX=Math.sin(g.bob*2.0)*0.012, bobY=Math.abs(Math.cos(g.bob*2.0))*0.014;
  const camM=M4.create();
  camM[0]=cam.right[0]; camM[1]=cam.right[1]; camM[2]=cam.right[2]; camM[3]=0;
  camM[4]=cam.up[0]; camM[5]=cam.up[1]; camM[6]=cam.up[2]; camM[7]=0;
  camM[8]=-cam.dir[0]; camM[9]=-cam.dir[1]; camM[10]=-cam.dir[2]; camM[11]=0;
  /* camera basis in world space, translated to the eye: a pure rotation put
     the whole first-person arm at the world origin. */
  camM[12]=cam.pos[0]; camM[13]=cam.pos[1]; camM[14]=cam.pos[2]; camM[15]=1;

  /* ---- arm (sleeve -> forearm -> hand), always visible ------------------ */
  const dayF=g.day===undefined?1:g.day;
  const warm=dayF*0.85+0.15;
  const glow=g.player.heldLight===undefined?1:g.player.heldLight;
  const bx=bobX*0.8, by=bobY*0.9;
  const elbow=[0.55+bx, -0.62+by-sw*0.03, -0.30];
  const mid  =[0.47+bx-sw*0.04, -0.48+by-sw*0.06, -0.44-sw*0.02];
  const wrist=[0.39+bx-sw*0.08, -0.38+by-sw*0.13, -0.60-sw*0.04];
  const model=M4.create();
  const skinT=TJ.layer['pl_skin']!==undefined?TJ.layer['pl_skin']:TJ.layer['missing'];
  const clothT=TJ.layer['pl_cloth']!==undefined?TJ.layer['pl_cloth']:TJ.layer['missing'];
  gl.bindVertexArray(R.cube.vao);
  setPatches(p,[[0,0,1,1]]);
  u1f(p,'u_flags',0);
  u3f(p,'u_sunColor',0.50*warm*glow,0.48*warm*glow,0.45*warm*glow);
  const ambF=0.22+0.78*dayF;
  u3f(p,'u_skyAmbient',0.58*ambF*glow,0.62*ambF*glow,0.70*ambF*glow);
  /* sleeve runs all the way to the cuff; only the wrist is bare skin */
  const cuff=[wrist[0]+(mid[0]-wrist[0])*0.42, wrist[1]+(mid[1]-wrist[1])*0.42, wrist[2]+(mid[2]-wrist[2])*0.42];
  _boxSeg(model, camM, elbow, cuff, 0.100);
  u1f(p,'u_tile',clothT);
  u4f(p,'u_color',0.44,0.50,0.74,1);
  um4(p,'u_model',model);
  gl.drawElements(gl.TRIANGLES,R.cube.count,gl.UNSIGNED_SHORT,0);
  /* forearm */
  _boxSeg(model, camM, cuff, wrist, 0.074);
  u1f(p,'u_tile',skinT);
  u4f(p,'u_color',0.94,0.84,0.76,1);
  um4(p,'u_model',model);
  gl.drawElements(gl.TRIANGLES,R.cube.count,gl.UNSIGNED_SHORT,0);
  /* fist */
  _boxAt(model, camM, wrist[0]-0.02, wrist[1]+0.02, wrist[2]-0.045, 0.098,0.088,0.118,
    -0.55-sw*0.6, -0.15, 0.10);
  u4f(p,'u_color',0.94,0.82,0.72,1);
  um4(p,'u_model',model);
  gl.drawElements(gl.TRIANGLES,R.cube.count,gl.UNSIGNED_SHORT,0);

  if(!item || !item.id) return;
  /* ---- held item ------------------------------------------------------- */
  u1f(p,'u_flags',2);
  const blockId=B.placeOf(item.id);
  const isBlock = blockId!==undefined;
  /* the item sits above/inward of the fist so the fingers overlap its base */
  const ix=wrist[0]-0.035-sw*0.06, iy=wrist[1]+0.030-sw*0.10, iz=wrist[2]-0.10-sw*0.03;
  if(isBlock){
    const def=B.defs[blockId];
    _boxAt(model, camM, ix, iy, iz, 0.165,0.165,0.165, 0.12+sw*0.85, -0.62, 0.10);
    u1f(p,'u_flags',0);
    for(let f=0;f<6;f++){
      const tile=B.faceTile(def,f);
      u1f(p,'u_tile',tile);
      u4f(p,'u_color',1,1,1,1);
      um4(p,'u_model',model);
      gl.drawElements(gl.TRIANGLES,6,gl.UNSIGNED_SHORT,f*12);
    }
  } else {
    const icon=B.items[item.id] && B.items[item.id].icon;
    const layer=TJ.layer[icon]!==undefined?TJ.layer[icon]:TJ.layer['missing'];
    /* thin sprite card, angled so the tool reads as a 3D object in the hand */
    _boxAt(model, camM, ix-0.012, iy+0.03, iz+0.02, 0.195,0.235,0.024, 0.02+sw*0.7, -0.30+sw*0.2, 0.30);
    u1f(p,'u_tile',layer);
    u4f(p,'u_color',1,1,1,1);
    setPatches(p,[[0,0,1,1]]);
    um4(p,'u_model',model);
    /* only the two large faces: the rim would stretch the icon */
    gl.drawElements(gl.TRIANGLES,12,gl.UNSIGNED_SHORT,24*2);
  }
};

R.passSSAO = function(cam){
  const gl=R.gl;
  gl.bindFramebuffer(gl.FRAMEBUFFER,R.ssaoFBO.fbo);
  const w=Math.max(2,R.w>>1), h=Math.max(2,R.h>>1);
  gl.viewport(0,0,w,h);
  gl.disable(gl.DEPTH_TEST);
  gl.useProgram(R.prog.ssao.p);
  gl.bindVertexArray(R.quadVAO);
  bindTex(R.prog.ssao,'u_depth',R.sceneFBO.depth,0);
  um4(R.prog.ssao,'u_invProj',cam.invProj);
  um4(R.prog.ssao,'u_proj',cam.proj);
  /* u_active must be the *viewport* size, not the full active frame: the SSAO
     target is half resolution, so passing the full size made auv span only
     0..0.5 and the whole AO buffer ended up sampling (and behaving like) a
     zoomed-in, offset copy of the frame. */
  u2f(R.prog.ssao,'u_active',w,h);
  u2f(R.prog.ssao,'u_uvScale',R.uvScale[0],R.uvScale[1]);
  u1f(R.prog.ssao,'u_radius',R.aoRadius||0.8);
  gl.drawArrays(gl.TRIANGLES,0,3);
  gl.enable(gl.DEPTH_TEST);
};
R.passBlur = function(src,dst,w,h,depthAware,cam,normalAware){
  const gl=R.gl;
  gl.bindFramebuffer(gl.FRAMEBUFFER,dst.fbo);
  gl.viewport(0,0,w,h);
  w=Math.max(2,w); h=Math.max(2,h);
  gl.disable(gl.DEPTH_TEST);
  gl.useProgram(R.prog.blur.p);
  gl.bindVertexArray(R.quadVAO);
  bindTex(R.prog.blur,'u_tex',src,0);
  bindTex(R.prog.blur,'u_depth',R.sceneFBO.depth,1);
  u1f(R.prog.blur,'u_depthAware',depthAware?1:0);
  u1f(R.prog.blur,'u_normalAware',normalAware?1:0);
  if(normalAware && cam) um4(R.prog.blur,'u_invProj',cam.invProj); else um4(R.prog.blur,'u_invProj',R._idMat4||(R._idMat4=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1])));
  /* v_uv is relative to the active sub-viewport, so the kernel step is one
     texel of the active half-res buffer; the depth buffer however still lives
     in the full-size allocation and needs the uvScale remap. */
  u2f(R.prog.blur,'u_texel',1/w,1/h);
  u2f(R.prog.blur,'u_uvScale',R.uvScale[0],R.uvScale[1]);
  u1f(R.prog.blur,'u_upscale',0);
  gl.drawArrays(gl.TRIANGLES,0,3);
  gl.enable(gl.DEPTH_TEST);
};
R.passGod = function(cam,g){
  const gl=R.gl;
  gl.bindFramebuffer(gl.FRAMEBUFFER,R.godFBO.fbo);
  const gw=Math.max(2,R.w>>2), gh=Math.max(2,R.h>>2);
  gl.viewport(0,0,gw,gh);
  gl.disable(gl.DEPTH_TEST);
  gl.useProgram(R.prog.god.p);
  gl.bindVertexArray(R.quadVAO);
  bindTex(R.prog.god,'u_depth',R.sceneFBO.depth,0);
  um4(R.prog.god,'u_invVP',cam.invVP);
  u3f(R.prog.god,'u_camPos',cam.pos[0],cam.pos[1],cam.pos[2]);
  u3f(R.prog.god,'u_sunDir',g.sunDir[0],g.sunDir[1],g.sunDir[2]);
  u1f(R.prog.god,'u_day',g.day);
  const suv=R.sunScreenUV||[0.5,0.5];
  u2f(R.prog.god,'u_sunUV',suv[0],suv[1]);
  u2f(R.prog.god,'u_active',R.w,R.h);
  u2f(R.prog.god,'u_uvScale',R.uvScale[0],R.uvScale[1]);
  u2f(R.prog.god,'u_res',gw,gh);
  gl.drawArrays(gl.TRIANGLES,0,3);
  gl.enable(gl.DEPTH_TEST);
};
R.passGodBlur = function(cam,g){
  const gl=R.gl;
  gl.bindFramebuffer(gl.FRAMEBUFFER,R.godBlurFBO.fbo);
  gl.viewport(0,0,Math.max(2,R.w>>2),Math.max(2,R.h>>2));
  gl.disable(gl.DEPTH_TEST);
  gl.useProgram(R.prog.godblur.p);
  gl.bindVertexArray(R.quadVAO);
  bindTex(R.prog.godblur,'u_tex',R.godFBO.color,0);
  const suv=R.sunScreenUV||[0.5,0.5];
  u2f(R.prog.godblur,'u_sunUV',suv[0]*R.uvScale[0],suv[1]*R.uvScale[1]);
  u1f(R.prog.godblur,'u_density',0.85);
  gl.drawArrays(gl.TRIANGLES,0,3);
  gl.enable(gl.DEPTH_TEST);
};
R.passBloom = function(){
  const gl=R.gl;
  const lv=R.bloomFBO;
  gl.disable(gl.DEPTH_TEST);
  gl.useProgram(R.prog.bright.p);
  gl.bindVertexArray(R.quadVAO);
  gl.bindFramebuffer(gl.FRAMEBUFFER,lv[0].fbo);
  gl.viewport(0,0,Math.max(2,R.w>>1),Math.max(2,R.h>>1));
  bindTex(R.prog.bright,'u_tex',R.sceneFBO.color,0);
  u1f(R.prog.bright,'u_threshold',1.28);
  u2f(R.prog.bright,'u_texel',1/R.allocW,1/R.allocH);
  gl.drawArrays(gl.TRIANGLES,0,3);
  gl.useProgram(R.prog.down.p);
  for(let i=1;i<lv.length;i++){
    gl.bindFramebuffer(gl.FRAMEBUFFER,lv[i].fbo);
    gl.viewport(0,0,Math.max(2,R.w>>(i+1)),Math.max(2,R.h>>(i+1)));
    bindTex(R.prog.down,'u_tex',lv[i-1].color,0);
    u2f(R.prog.down,'u_texel',1/Math.max(2,R.allocW>>i),1/Math.max(2,R.allocH>>i));
    gl.drawArrays(gl.TRIANGLES,0,3);
  }
  gl.useProgram(R.prog.up.p);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE,gl.ONE);
  for(let i=lv.length-1;i>0;i--){
    gl.bindFramebuffer(gl.FRAMEBUFFER,lv[i-1].fbo);
    gl.viewport(0,0,Math.max(2,R.w>>i),Math.max(2,R.h>>i));
    bindTex(R.prog.up,'u_tex',lv[i].color,0);
    u2f(R.prog.up,'u_texel',1/Math.max(2,R.allocW>>(i+1)),1/Math.max(2,R.allocH>>(i+1)));
    gl.drawArrays(gl.TRIANGLES,0,3);
  }
  gl.disable(gl.BLEND);
  gl.enable(gl.DEPTH_TEST);
};
R.passPost = function(cam,g,underwater){
  const gl=R.gl;
  gl.bindFramebuffer(gl.FRAMEBUFFER,R.ldrFBO.fbo);
  gl.viewport(0,0,R.cw,R.ch);
  gl.disable(gl.DEPTH_TEST);
  const p=R.prog.post;
  gl.useProgram(p.p);
  gl.bindVertexArray(R.quadVAO);
  bindTex(p,'u_scene',R.sceneFBO.color,0);
  bindTex(p,'u_ao',(R.ssaoOn&&R.ssaoFBO)?R.ssaoFBO.color:R.dummy,1);
  bindTex(p,'u_bloom',(R.bloomOn&&R.bloomFBO.length)?R.bloomFBO[0].color:R.dummy,2);
  bindTex(p,'u_god',(R.godOn&&R.godBlurFBO)?R.godBlurFBO.color:R.dummy,3);
  bindTex(p,'u_depth',R.sceneFBO.depth,4);
  u1f(p,'u_aoAmt',R.ssaoOn?(R.aoAmount||0.44):0);
  u1f(p,'u_bloomAmt',R.bloomOn?0.08:0);
  u1f(p,'u_godAmt',R.godOn?0.16:0);
  u1f(p,'u_exposure',g.exposure);
  u1f(p,'u_underwater',underwater?1:0);
  u1f(p,'u_time',g.time);
  const suv=R.sunScreenUV||[0.5,0.5];
  u2f(p,'u_sunUV',suv[0],suv[1]);
  u2f(p,'u_res',R.cw,R.ch);
  u2f(p,'u_uvScale',R.uvScale[0],R.uvScale[1]);
  u2f(p,'u_texel',1/R.cw,1/R.ch);
  u1f(p,'u_quality',R.quality);
  gl.drawArrays(gl.TRIANGLES,0,3);
  gl.enable(gl.DEPTH_TEST);
};
R.passFXAA = function(){
  const gl=R.gl;
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  gl.viewport(0,0,R.canvas.width,R.canvas.height);
  gl.disable(gl.DEPTH_TEST);
  const p=R.prog.fxaa;
  gl.useProgram(p.p);
  gl.bindVertexArray(R.quadVAO);
  bindTex(p,'u_tex',R.ldrFBO.color,0);
  u2f(p,'u_texel',1/R.cw,1/R.ch);
  gl.drawArrays(gl.TRIANGLES,0,3);
  gl.enable(gl.DEPTH_TEST);
};
let u1iCount=0;

/* ---------------------------------------------------------------
   Character portrait: renders the real player model into an
   offscreen target and copies it to a 2D canvas for the Body
   window (same trick the original uses for its body image).
   --------------------------------------------------------------- */
R.renderPortrait = function(canvas, player){
  const gl=R.gl;
  if(!R.prog || !R.cube) return;
  const w=canvas.width|0, h=canvas.height|0;
  if(!R.portraitFBO || R.portraitFBO.w!==w || R.portraitFBO.h!==h){
    if(R.portraitFBO){
      gl.deleteFramebuffer(R.portraitFBO.fbo);
      gl.deleteTexture(R.portraitFBO.color);
      gl.deleteTexture(R.portraitFBO.depth);
    }
    R.portraitFBO=makeFBO(w,h,'rgba',true);
    R.portraitPixels=new Uint8Array(w*h*4);
  }
  const fb=R.portraitFBO;
  const proj=U.m4.create(), view=U.m4.create(), vp=U.m4.create();
  U.m4.perspective(proj, 26*Math.PI/180, w/h, 0.1, 40);
  U.m4.lookAt(view, [0, 1.02, 4.45], [0, 0.93, 0], [0,1,0]);
  U.m4.mul(vp, proj, view);
  gl.bindFramebuffer(gl.FRAMEBUFFER,fb.fbo);
  gl.viewport(0,0,w,h);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  gl.cullFace(gl.BACK);
  gl.disable(gl.BLEND);
  gl.clearColor(0.09,0.09,0.10,1);
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  const p=R.prog.entity;
  gl.useProgram(p.p);
  um4(p,'u_vp',vp);
  u3f(p,'u_camPos',0,1.02,4.45);
  u3f(p,'u_sunDir',0.45,0.78,0.44);
  u3f(p,'u_sunColor',0.95,0.92,0.86);
  u3f(p,'u_skyAmbient',0.42,0.44,0.5);
  u3f(p,'u_blockColor',0.35,0.28,0.2);
  u3f(p,'u_fogColor',0,0,0);
  u1f(p,'u_fogRange',1e9);
  u1f(p,'u_fogStart',0);
  u1f(p,'u_shadowEnable',0);
  bindShadowUniforms(p);
  bindArr(p,'u_atlas',R.texAtlas,0);
  gl.uniform4f(uni(p,'u_color'),1,1,1,1);
  gl.uniform1f(uni(p,'u_flags'),0);
  R.portraitVP=vp;
  R.portraitModel=M4.create();
  M4.fromRotationTranslation(R.portraitModel, 0,0,0, 0,0,0, 1);
  gl.bindVertexArray(R.cube.vao);
  if(R.drawPlayerModel) R.drawPlayerModel(p, R.portraitModel, player||null, 1.0);
  else {
    /* fallback: plain block figure so the window is never empty */
    gl.uniform1f(uni(p,'u_tile'),TJ.layer['missing']);
    SC.R.setPatches(p,[[0,0,1,1]]);
    um4(p,'u_model',R.portraitModel);
    gl.bindVertexArray(R.cube.vao);
    gl.drawElements(gl.TRIANGLES,R.cube.count,gl.UNSIGNED_SHORT,0);
  }
  gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,R.portraitPixels);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  const ctx=canvas.getContext('2d');
  const img=ctx.createImageData(w,h);
  /* GL is bottom-up: flip rows for the 2D canvas */
  for(let y=0;y<h;y++){
    const s=(h-1-y)*w*4, d=y*w*4;
    img.data.set(R.portraitPixels.subarray(s,s+w*4), d);
  }
  ctx.putImageData(img,0,0);
};
})();
