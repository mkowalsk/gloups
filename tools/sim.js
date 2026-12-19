// Équilibre : l'équipe automatique joue N parties ; on compte victoires, durée, englués.
// Usage : node tools/sim.js <astronautes 2-4> <parties> [niveau facile|normal|difficile|expert] [cartes laissées 1|2]
// Variables d'environnement :
//   SEED  graine (défaut 1) ; ROLES  rôles imposés, ex. "pilote,meca" ;
//   MAX, START  jauge et Gloups de départ (remplacent ceux du niveau) ;
//   COMP  composition du paquet en JSON, ex. '{"run2":"AABB","jet":"F"}'.
const G = require('../engine.js');
const AI = require('./ai.js');
const [, , na = '2', N = '100', level = 'normal', left = '1'] = process.argv;
const n = +na, rng = G.seeded(+(process.env.SEED || 1));
const opt = { n, level, left: +left };
if (process.env.ROLES) opt.roles = process.env.ROLES.split(',');
if (process.env.MAX) opt.max = +process.env.MAX;
if (process.env.START) opt.start = +process.env.START;
if (process.env.TICK) opt.tick = +process.env.TICK;
if (process.env.NEED) opt.need = +process.env.NEED;
if (process.env.BLOCK) opt.rules = { block: 1 };
if (process.env.COMP) opt.comp = JSON.parse(process.env.COMP);

let wins = 0, manches = 0, mWin = 0, eng = 0, gEnd = 0, timeouts = 0;
const dist = {};
const t0 = Date.now();
for (let g = 0; g < +N; g++) {
  let s = G.newGame(opt, rng);
  while (!s.over && s.manche < 40) s = AI.playManche(s, rng);
  if (!s.over) timeouts++;
  if (s.over === 'win') { wins++; mWin += s.manche; }
  manches += s.manche; eng += s.englues; gEnd += s.gl.length;
  dist[s.manche] = (dist[s.manche] || 0) + 1;
}
const p = wins / N, z = 1.96, d = 1 + z * z / N;
const c = (p + z * z / (2 * N)) / d, h = z * Math.sqrt(p * (1 - p) / N + z * z / (4 * N * N)) / d;
console.log(`${n} astronautes, ${level}, ${left} carte(s) laissée(s), ${N} parties${opt.roles ? ', rôles ' + opt.roles : ''}${opt.max ? ', jauge ' + opt.max : ''}${opt.start != null ? ', départ ' + opt.start : ''}${opt.need ? ', pièces ' + opt.need : ''}${opt.tick != null ? ', tic ' + opt.tick : ''}${opt.rules ? ', Gloups bloquants' : ''}${opt.comp ? ', paquet ' + JSON.stringify(opt.comp) : ''}`
  + ` | victoires ${(100 * p).toFixed(1)} % [${(100 * (c - h)).toFixed(0)}–${(100 * (c + h)).toFixed(0)}]`
  + ` | manches ${(manches / N).toFixed(1)} (victoire ${wins ? (mWin / wins).toFixed(1) : '-'})`
  + ` | englués/partie ${(eng / N).toFixed(2)} | Gloups à la fin ${(gEnd / N).toFixed(1)}${timeouts ? ` | ${timeouts} parties interrompues` : ''}`
  + ` | ${((Date.now() - t0) / N).toFixed(0)} ms/partie`);
if (process.env.DIST) console.log(Object.entries(dist).map(([k, v]) => `${k}:${v}`).join(' '));
