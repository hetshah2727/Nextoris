export const vertexSource = `
attribute vec2 position;
void main() { gl_Position = vec4(position, 0., 1.); }
`;

export const fragmentSource = `
precision highp float;
uniform vec2 resolution, pointer;
uniform float uTime, uProgress, softness, grain;
uniform vec3 primary, secondary, accent, highlight, pink, base, ink;
float hash(vec2 p) {
  return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);
}
float mergeFields(float a,float b,float k) {
  float h=clamp(.5+.5*(b-a)/k,0.,1.);
  return mix(b,a,h)-k*h*(1.-h);
}
void main() {
  float t=uTime;
  vec2 p=(gl_FragCoord.xy-.5*resolution)/min(resolution.x,resolution.y);
  // Compress ultra-wide coordinates so both orbital centres remain in frame.
  p.x /= max(1.,resolution.x/resolution.y*.68);
  p += pointer;
  float phase=mod(uProgress,3.);
  vec3 weights=vec3(1.-smoothstep(.35,1.,phase)+smoothstep(2.35,3.,phase),
    smoothstep(.35,1.,phase)-smoothstep(1.35,2.,phase),
    smoothstep(1.35,2.,phase)-smoothstep(2.35,3.,phase));
  vec2 q=p+.12*vec2(sin(3.2*p.y+t*.29),cos(2.9*p.x-t*.24));
  q+=.055*vec2(sin(q.y*7.-t*.31),sin(q.x*5.+t*.27));
  float crest=q.y+.16+.23*sin(q.x*4.6+t*.22)+.09*cos(q.x*8.-t*.19);
  float curtain=abs(crest)-(.105+.05*sin(5.*q.x+t*.24));
  float a=length(q-vec2(.42+.13*cos(t*.18),-.24+.11*sin(t*.21)));
  float b=length(q-vec2(-.49+.09*sin(t*.2),.29));
  float blooms=mergeFields(a-.40,b-.27,.16);
  float halos=mergeFields(abs(a-.43)-.068,abs(b-.50)-.082,.045);
  float d=dot(weights,vec3(curtain,blooms,halos));
  float feather=softness+weights.y*.15;
  float core=1.-smoothstep(-feather,feather,d);
  float glow=exp(-max(d,0.)*7.);
  float flow=3.9*q.x+2.1*q.y+1.8*crest+1.4*sin(2.6*q.x-t*.23)+t*.31;
  vec3 color=mix(primary,secondary,.5+.5*sin(flow));
  color=mix(color,accent,smoothstep(-.3,.95,cos(flow*.89+q.y*3.)));
  color=mix(color,highlight,.74*smoothstep(.4,1.,sin(flow*.74-q.x*2.)));
  color=mix(color,pink,.82*smoothstep(.44,1.,sin(flow*.65+t*.12)));
  float pocket=weights.y*(1.-smoothstep(.35,1.12,length(p-vec2(.14,-.09))));
  vec3 ground=mix(base,ink,pocket*.92);
  vec3 result=mix(ground,color,.25*glow+.70*core);
  result=mix(result,base,.62*weights.y*exp(-12.*min(a,b)*min(a,b))+.15*weights.z*exp(-30.*abs(d+.035)));
  vec2 starCell=gl_FragCoord.xy/19.;
  float stars=step(.975,hash(floor(starCell)))*(1.-smoothstep(.015,.08,length(fract(starCell)-.5)));
  result+=vec3(weights.x*stars*core*.48+(hash(gl_FragCoord.xy)-.5)*grain);
  gl_FragColor=vec4(result,1.);
}
`;
