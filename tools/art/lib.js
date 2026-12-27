// 挿絵の土台。形を式で書き、光を計算して、最後に銅版画の線を刻む。素材は一切借りていない
const GLSL = `precision highp float;
uniform vec2 R; uniform vec2 O; uniform float AA; uniform sampler2D S;
float h1(float n){return fract(sin(n)*43758.5453);}
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*ns(p);p=p*2.03+vec3(1.7,9.2,3.1);a*=.5;}return s;}
mat2 ro(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float sm(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.,1.);return mix(b,a,h)-k*h*(1.-h);}
float cap(vec3 p,vec3 a,vec3 b,float r0,float r1){vec3 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);return length(pa-ba*h)-mix(r0,r1,h);}
float box(vec3 p,vec3 b,float r){vec3 q=abs(p)-b;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
// 銅版画の線。暗いところほど線が太り、いちばん暗いところでは交差する
vec3 etch(vec3 c,vec2 px){float l=dot(c,vec3(.3,.55,.15));vec2 q=px;float w=(fb(vec3(q*.006,2.))-.5)*26.;
 float a=.5+.5*sin((q.x*.42+q.y*.9+w)*1.02),b=.5+.5*sin((q.x*-.8+q.y*.55+w*.7)*1.02);
 float t=clamp(pow(l,.55)*1.25,0.,1.);
 float m=smoothstep(t-.28,t+.28,a)*smoothstep(.98,.55,t),n=smoothstep(t+.02,t+.5,b)*smoothstep(.62,.2,t);
 c*=1.-.40*m;c*=1.-.30*n;c+=vec3(.9,.72,.5)*.05*smoothstep(.75,1.,a)*smoothstep(.12,.35,t)*smoothstep(.9,.4,t);
 return c*(.93+.14*h2(floor(px)));}
vec3 tone(vec3 c){c=max(c,0.);c=c*(2.2*c+.1)/(c*(2.1*c+.75)+.14);return pow(c,vec3(.92));}
`;
function render({ w, h, body, sil, name, q = 0.86 }) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; document.body.append(c);
  const g = c.getContext('webgl', { preserveDrawingBuffer: true, alpha: true, premultipliedAlpha: false });
  const sh = (t, s) => { const o = g.createShader(t); g.shaderSource(o, s); g.compileShader(o); if (!g.getShaderParameter(o, g.COMPILE_STATUS)) throw Error(g.getShaderInfoLog(o)); return o; };
  const p = g.createProgram(); g.attachShader(p, sh(g.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0,1);}')); g.attachShader(p, sh(g.FRAGMENT_SHADER, GLSL + body)); g.linkProgram(p);
  if (!g.getProgramParameter(p, g.LINK_STATUS)) throw Error(g.getProgramInfoLog(p)); g.useProgram(p);
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW); g.enableVertexAttribArray(0); g.bindAttribLocation(p, 0, 'a'); g.vertexAttribPointer(g.getAttribLocation(p, 'a'), 2, g.FLOAT, false, 0, 0);
  g.uniform2f(g.getUniformLocation(p, 'R'), w, h);
  if (sil) { g.bindTexture(g.TEXTURE_2D, g.createTexture()); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, sil); for (const k of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T]) g.texParameteri(g.TEXTURE_2D, k, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR); }
  g.viewport(0, 0, w, h); g.enable(g.SCISSOR_TEST);
  for (let y = 0; y < h; y += 60) { g.scissor(0, y, w, 60); g.drawArrays(g.TRIANGLES, 0, 3); g.finish(); }   // 細く分けて描き、画面の描画を止めない
  const u = atob(c.toDataURL(name.endsWith('png') ? 'image/png' : 'image/webp', q).split(',')[1]), b = Uint8Array.from(u, x => x.charCodeAt(0));
  const o = new XMLHttpRequest(); o.open('POST', '/save?name=' + name, false); o.send(b); console.log(name + ' ' + b.length);
}
