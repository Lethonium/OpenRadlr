// Generated from openradlr-sim by tools/solo-physics.sh.
export const sourceHash = "5ae6d92972d577f8c6014217826e82082c6af3d2b5b4e7d1aed917327aed672d";
const env = Math;

function asmFunc(imports) {
 var Math_imul = Math.imul;
 var Math_fround = Math.fround;
 var Math_abs = Math.abs;
 var Math_clz32 = Math.clz32;
 var Math_min = Math.min;
 var Math_max = Math.max;
 var Math_floor = Math.floor;
 var Math_ceil = Math.ceil;
 var Math_trunc = Math.trunc;
 var Math_sqrt = Math.sqrt;
 var env = imports.env;
 var pow = env.pow;
 var atan = env.atan;
 var cos = env.cos;
 var sin = env.sin;
 function air_density() {
  return 1.225;
 }

 function bike_mass($0) {
  $0 = +$0;
  return +($0 + 10.0);
 }

 function drag_area($0) {
  $0 = +$0;
  $0 = $0 < 30.0 ? 30.0 : $0;
  return +(+pow(+(($0 > 200.0 ? 200.0 : $0) / 75.0), .6666666666666666) * .4);
 }

 function rolling() {
  return .005;
 }

 function solo_step($0, $1, $2, $3, $4) {
  $0 = +$0;
  $1 = +$1;
  $2 = +$2;
  $3 = +$3;
  $4 = +$4;
  var $5 = 0.0, $6 = 0, $7 = 0.0, $8 = 0.0, $9 = 0.0;
  $2 = $2 != $2 ? 0.0 : $2;
  $5 = $2 > 0.0 ? $2 : 0.0;
  $6 = $1 != $1;
  $2 = $6 ? 1.0 : $1;
  $2 = $5 / ($2 > 1.0 ? $2 : 1.0);
  $7 = $0 + 10.0;
  $8 = $7 * 9.80665;
  $3 = +atan(+($3 / 100.0));
  $5 = $6 ? 0.0 : $1;
  $5 = $5 > 0.0 ? $5 : 0.0;
  if ($5 > 0.0 | $2 > 0.0) {
   $9 = $8 * .005 * +cos(+$3)
  }
  $0 = $0 < 30.0 ? 30.0 : $0;
  $0 = +pow(+(($0 > 200.0 ? 200.0 : $0) / 75.0), .6666666666666666);
  $0 = $1 + $4 * (($2 - $8 * +sin(+$3) - $9 + $5 * ($5 * ($0 * -.4 * .6125))) / $7);
  $0 = $0 < 0.0 ? 0.0 : $0;
  return +($0 > 30.0 ? 30.0 : $0);
 }

 return {
  "air_density": air_density,
  "bike_mass": bike_mass,
  "drag_area": drag_area,
  "rolling": rolling,
  "solo_step": solo_step
 };
}

var retasmFunc = asmFunc({
  "env": env,
});
export var air_density = retasmFunc.air_density;
export var bike_mass = retasmFunc.bike_mass;
export var drag_area = retasmFunc.drag_area;
export var rolling = retasmFunc.rolling;
export var solo_step = retasmFunc.solo_step;
