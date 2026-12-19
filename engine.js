/* Gloups ! — moteur de jeu (sans affichage), partagé par index.html et tools/.
   L'état est un objet JSON pur : il se sauvegarde tel quel dans localStorage. */
(function (root) {
'use strict';

/* ---------- la station ---------- */
// 3 étages × 4 colonnes ; x, y = colonne, étage (0 = haut).
const MODS = [
  { n: 'Observatoire', x: 0, y: 0, vent: true },
  { n: 'Pilotage',     x: 1, y: 0 },
  { n: 'Labo',         x: 2, y: 0, src: 'v' },
  { n: 'Antenne',      x: 3, y: 0, vent: true },
  { n: 'Atelier',      x: 0, y: 1, src: 'j' },
  { n: 'Sas central',  x: 1, y: 1 },
  { n: 'Cantine',      x: 2, y: 1 },
  { n: 'Dortoir',      x: 3, y: 1 },
  { n: 'Serre',        x: 0, y: 2, vent: true },
  { n: 'Recyclage',    x: 1, y: 2, src: 'b' },
  { n: 'Soute',        x: 2, y: 2 },
  { n: 'Hangar',       x: 3, y: 2 },
];
// [a, b, nature] : c = couloir, a = ascenseur, e = échelle
const EDGES = [
  [0, 1, 'c'], [1, 2, 'c'], [2, 3, 'c'], [4, 5, 'c'], [5, 6, 'c'], [6, 7, 'c'], [8, 9, 'c'], [9, 10, 'c'], [10, 11, 'c'],
  [0, 4, 'e'], [4, 8, 'e'], [1, 5, 'a'], [5, 9, 'a'], [2, 6, 'e'], [7, 11, 'e'],
];
const START = 5, HANGAR = 11, VENTS = [0, 3, 8];
const PIECES = ['j', 'v', 'b'];
const PIECE = { j: { n: 'câble', c: 'jaune' }, v: { n: 'puce', c: 'verte' }, b: { n: 'tuyau', c: 'bleu' } };
const SRC = { j: 4, v: 2, b: 9 };
const ADJ = MODS.map(() => []);
EDGES.forEach(([a, b], e) => { ADJ[a].push({ m: b, e }); ADJ[b].push({ m: a, e }); });
const MAXDOORS = 3;

const ROLES = {
  pilote: { n: 'Pilote',     d: 'Ses déplacements font 1 module de plus.' },
  meca:   { n: 'Mécano',     d: 'Porte 2 pièces au lieu d\u2019une.' },
  inge:   { n: 'Ingénieure', d: 'À chacun de ses tours, peut fermer une porte en plus.' },
  robot:  { n: 'Robot',      d: 'Les Gloups ne l’intéressent pas : il n’est jamais englué.' },
};
const ROLE_KEYS = Object.keys(ROLES);

// Jauge d'invasion selon le niveau et le nombre d'astronautes (2, 3, 4).
// Réglée par tools/sim.js : l'équipe automatique gagne environ 90 / 70 / 45 % des parties.
const LEVELS = {
  facile:    { n: 'Facile',    max: { 2: 12, 3: 10, 4: 8 } },
  normal:    { n: 'Normal',    max: { 2: 10, 3: 8,  4: 7 } },
  difficile: { n: 'Difficile', max: { 2: 8,  3: 7,  4: 6 } },
  // Expert : portes fragiles, décollage après le jeu des Gloups, Gloups qui ne dorment jamais.
  expert:    { n: 'Expert',    max: { 2: 8,  3: 7,  4: 6 }, rules: { fragile: 1, late: 1, awake: 1 } },
};
const START_GLOUPS = 2;

/* ---------- les cartes ---------- */
// Moitié astronaute
const TOPS = {
  run2: { t: 'run', k: 2 },
  run3: { t: 'run', k: 3 },
  door: { t: 'run', k: 1, door: 1 },
  jet:  { t: 'jet' },
  sas:  { t: 'run', k: 1, eject: 1 },
  tube: { t: 'run', k: 2, tube: 1 },
};
// Moitié Gloups : mv = déplacement (none | one | all), sp = nombre de nouveaux Gloups
const BOTS = {
  A: { mv: 'none', sp: 0 }, B: { mv: 'one', sp: 0 }, C: { mv: 'all', sp: 0 },
  D: { mv: 'none', sp: 1 }, E: { mv: 'one', sp: 1 }, F: { mv: 'none', sp: 2 },
  G: { mv: 'all', sp: 1 },
};
// Composition du paquet : moitié astronaute → moitiés Gloups
const COMP = {
  run2: 'AABBBCD',
  run3: 'BCCDE',
  door: 'BCCD',
  jet:  'CEG',
  sas:  'DEG',
  tube: 'BC',
};
function makeCards(comp) {
  comp = comp || COMP;
  const cards = []; let v = 0;
  for (const top of Object.keys(comp)) for (const b of comp[top]) {
    const B = BOTS[b], sp = [];
    for (let i = 0; i < B.sp; i++) sp.push(VENTS[(v++) % VENTS.length]);
    cards.push({ top, mv: B.mv, sp });
  }
  return cards;
}

/* ---------- utilitaires ---------- */
function shuffle(a, rng) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function seeded(seed) {
  let a = seed >>> 0;
  return () => { a = a + 0x6D2B79F5 >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const cap = (s, a) => s.roles[a] === 'meca' ? 2 : 1;
const isRobot = (s, a) => s.roles[a] === 'robot';
const gloupAt = (s, m) => s.gl.indexOf(m) >= 0;
const doorOn = (s, e) => s.doors.indexOf(e) >= 0;

// Pièces qui manquent encore à la navette (multiensemble).
function remaining(s) {
  const r = s.need.slice();
  for (const p of s.got) { const i = r.indexOf(p); if (i >= 0) r.splice(i, 1); }
  return r;
}
// Distances pour les Gloups (les portes bloquent).
function gDist(s, from) {
  const d = Array(MODS.length).fill(Infinity); d[from] = 0; const q = [from];
  while (q.length) { const m = q.shift(); for (const { m: o, e } of ADJ[m]) if (d[o] === Infinity && !doorOn(s, e)) { d[o] = d[m] + 1; q.push(o); } }
  return d;
}
// Distances pour un astronaute (les portes ne bloquent pas ; les Gloups oui, sauf pour le robot).
function aDist(s, a, from) {
  const d = Array(MODS.length).fill(Infinity); d[from] = 0; const q = [from]; const rob = isRobot(s, a);
  while (q.length) { const m = q.shift(); for (const { m: o } of ADJ[m]) if (d[o] === Infinity && canEnter(s, a, o)) { d[o] = d[m] + 1; q.push(o); } }
  return d;
}
function targets(s) { const t = []; for (let a = 0; a < s.n; a++) if (!isRobot(s, a)) t.push(a); return t; }

/* ---------- nouvelle partie ---------- */
// o : { n (astronautes, 2 à 4), roles, level, left (cartes laissées aux Gloups), comp }
function newGame(o, rng) {
  rng = rng || Math.random;
  const L = LEVELS[o.level || 'normal'];
  const roles = o.roles || shuffle(ROLE_KEYS.slice(), rng).slice(0, o.n);
  // La navette demande autant de pièces de chaque sorte qu'il y a d'astronautes.
  const need = [];
  if (o.need) { for (let i = 0; i < o.need; i++) need.push(PIECES[i % 3]); }
  else for (const p of PIECES) for (let i = 0; i < o.n; i++) need.push(p);
  const cards = makeCards(o.comp);
  const s = {
    n: o.n, roles, level: o.level || 'normal', max: o.max || L.max[o.n], rules: Object.assign({}, L.rules, o.rules), nleft: o.left || 1,
    pos: Array(o.n).fill(START), carry: roles.map(() => []), floor: MODS.map(() => []), doors: [], gl: [], gid: [], nid: 0,
    need: need.sort((x, y) => PIECES.indexOf(x) - PIECES.indexOf(y)), got: [],
    cards, deck: shuffle(cards.map((_, i) => i), rng), disc: [], row: [],
    tick: o.tick != null ? o.tick : 1, vi: 0, manche: 0, phase: 'choose', over: null,
    assign: [], done: [], act: null, englues: 0, ev: [], log: [],
  };
  const st = o.start != null ? o.start : START_GLOUPS;
  for (let i = 0; i < st; i++) addGloup(s, nextVent(s));
  startManche(s, rng);
  return s;
}
function draw(s, rng) {
  if (!s.deck.length) { s.deck = shuffle(s.disc, rng); s.disc = []; }
  return s.deck.shift();
}
function startManche(s, rng) {
  s.manche++;
  s.row = [];
  for (let i = 0; i < s.n + s.nleft; i++) s.row.push(draw(s, rng));
  s.assign = Array(s.n).fill(-1);
  s.done = Array(s.n).fill(false);
  s.act = null; s.phase = 'choose';
}

/* ---------- choix des cartes ---------- */
// ri = indice dans la rangée, ou -1 pour retirer.
function setAssign(s, a, ri) {
  if (s.phase !== 'choose') return false;
  if (ri >= 0) { const o = s.assign.indexOf(ri); if (o >= 0) s.assign[o] = s.assign[a]; }
  s.assign[a] = ri;
  return true;
}
const allAssigned = s => s.assign.every(x => x >= 0);
function leftovers(s) { return s.row.map((c, i) => i).filter(i => s.assign.indexOf(i) < 0); }
// Revenir au choix des cartes, tant qu'aucun astronaute n'a joué.
function backToChoose(s) {
  if (s.phase !== 'act' || s.act || s.done.some(Boolean)) return false;
  s.phase = 'choose'; return true;
}
function confirmChoice(s) {
  if (s.phase !== 'choose' || !allAssigned(s)) return false;
  s.phase = 'act'; return true;
}

/* ---------- actions d'un astronaute ---------- */
function begin(s, a) {
  if (s.phase !== 'act' || s.act || s.done[a]) return false;
  const T = TOPS[s.cards[s.row[s.assign[a]]].top];
  const pil = s.roles[a] === 'pilote' ? 1 : 0;
  s.act = { a, jet: T.t === 'jet' ? 1 : 0, steps: T.t === 'run' ? T.k + pil : 0,
            door: T.door || 0, idoor: s.roles[a] === 'inge' ? 1 : 0, eject: T.eject || 0, tube: T.tube || 0, path: [s.pos[a]] };
  autoDeposit(s, a);
  return true;
}
// Les Gloups ne bloquent pas le passage : on peut traverser leurs modules, et même s'y arrêter,
// mais tout astronaute qui finit la manche avec un Gloup est englué.
// (Ancienne règle, gardée en option : rules.block, on ne peut pas entrer chez un Gloup.)
function canEnter(s, a, m) { return !(s.rules && s.rules.block) || isRobot(s, a) || !gloupAt(s, m); }
// Modules où l'astronaute actif peut aller maintenant (un pas, ou n'importe où avec le jetpack).
function moveTargets(s) {
  const A = s.act; if (!A) return [];
  const a = A.a, p = s.pos[a];
  if (A.jet) return MODS.map((_, m) => m).filter(m => m !== p && canEnter(s, a, m));
  if (A.steps <= 0) return [];
  return ADJ[p].map(x => x.m).filter(m => canEnter(s, a, m));
}
function moveTo(s, m) {
  const A = s.act; if (!A || moveTargets(s).indexOf(m) < 0) return false;
  if (A.jet) A.jet = 0; else A.steps--;
  s.pos[A.a] = m; A.path.push(m);
  autoDeposit(s, A.a);
  return true;
}
function autoDeposit(s, a) {
  if (s.pos[a] !== HANGAR) return;
  const r = remaining(s), c = s.carry[a];
  for (let i = c.length - 1; i >= 0; i--) {
    const k = r.indexOf(c[i]);
    if (k >= 0) { s.got.push(c[i]); r.splice(k, 1); c.splice(i, 1); }
  }
}
function canTake(s, p) {
  const A = s.act; if (!A) return false;
  return s.pos[A.a] === SRC[p] && s.carry[A.a].length < cap(s, A.a);
}
function take(s, p) { if (!canTake(s, p)) return false; s.carry[s.act.a].push(p); return true; }
// Pièces posées par terre dans un module : n'importe quel astronaute peut les ramasser.
function canPick(s, k) {
  const A = s.act; if (!A) return false;
  return k < s.floor[s.pos[A.a]].length && s.carry[A.a].length < cap(s, A.a);
}
function pick(s, k) { if (!canPick(s, k)) return false; const A = s.act; s.carry[A.a].push(s.floor[s.pos[A.a]].splice(k, 1)[0]); autoDeposit(s, A.a); return true; }
// Poser une pièce : à sa source, elle retourne dans la réserve ; ailleurs, elle reste par terre.
function drop(s, i) {
  const A = s.act; if (!A || i >= s.carry[A.a].length) return false;
  const p = s.carry[A.a].splice(i, 1)[0], m = s.pos[A.a];
  if (SRC[p] !== m) s.floor[m].push(p);
  return true;
}
// Donner : à un astronaute du même module, ou à n'importe qui avec la carte Tube.
function canGive(s, b) {
  const A = s.act; if (!A || b === A.a || !s.carry[A.a].length || s.carry[b].length >= cap(s, b)) return false;
  return s.pos[b] === s.pos[A.a] || A.tube > 0;
}
function give(s, b, i) {
  const A = s.act; if (!canGive(s, b) || i >= s.carry[A.a].length) return false;
  if (s.pos[b] !== s.pos[A.a]) A.tube--;
  s.carry[b].push(s.carry[A.a].splice(i, 1)[0]);
  autoDeposit(s, b);
  return true;
}
// Portes : sur un couloir qui touche le module de l'astronaute actif.
function doorOptions(s) {
  const A = s.act; if (!A) return [];
  if (!(A.door > 0 || A.idoor > 0)) return [];
  return ADJ[s.pos[A.a]].map(x => x.e).filter(e => !doorOn(s, e));
}
// Rouvrir une porte fermée qui touche le module de l'astronaute actif (gratuit).
function openOptions(s) {
  const A = s.act; if (!A) return [];
  return ADJ[s.pos[A.a]].map(x => x.e).filter(e => doorOn(s, e));
}
function openDoor(s, e) {
  if (openOptions(s).indexOf(e) < 0) return false;
  s.doors.splice(s.doors.indexOf(e), 1); return true;
}
// Porte qui se rouvrira si on en ferme une de plus (null s'il en reste).
const oldestDoorIfFull = s => s.doors.length >= MAXDOORS ? s.doors[0] : null;
function closeDoor(s, e) {
  const A = s.act; if (doorOptions(s).indexOf(e) < 0) return false;
  if (A.door > 0) A.door--; else A.idoor--;
  s.doors.push(e); if (s.doors.length > MAXDOORS) s.doors.shift();
  return true;
}
// Sas : éjecter un Gloup du module de l'astronaute ou d'un module voisin.
function ejectOptions(s) {
  const A = s.act; if (!A || !A.eject) return [];
  const p = s.pos[A.a], near = [p].concat(ADJ[p].map(x => x.m));
  return s.gl.map((m, i) => i).filter(i => near.indexOf(s.gl[i]) >= 0);
}
function eject(s, gi) {
  if (ejectOptions(s).indexOf(gi) < 0) return false;
  s.act.eject--; s.gl.splice(gi, 1); s.gid.splice(gi, 1); return true;
}
function endAct(s, rng) {
  const A = s.act; if (!A) return false;
  s.done[A.a] = true; s.act = null;
  if (s.done.every(Boolean)) finishManche(s, rng);
  return true;
}

/* ---------- les Gloups ---------- */
function respawn(s) {
  const d = Array(MODS.length).fill(Infinity); d[START] = 0; const q = [START];
  while (q.length) { const m = q.shift(); for (const { m: o } of ADJ[m]) if (d[o] === Infinity) { d[o] = d[m] + 1; q.push(o); } }
  let best = START, bd = Infinity;
  MODS.forEach((_, m) => { if (!gloupAt(s, m) && d[m] < bd) { bd = d[m]; best = m; } });
  return best;
}
// À la fin de la résolution : tout astronaute (sauf le robot) qui partage un module avec un Gloup est englué.
function englueAll(s, ev) {
  for (let a = 0; a < s.n; a++) if (!isRobot(s, a) && gloupAt(s, s.pos[a])) {
    const m = s.pos[a];
    for (const p of s.carry[a]) if (SRC[p] !== m) s.floor[m].push(p);   // il lâche sa pièce sur place
    const to = respawn(s);
    ev.push({ k: 'englue', a, from: m, to, lost: s.carry[a].slice() });
    s.carry[a] = []; s.pos[a] = to; s.englues++;
  }
}
// Distance de chaque module à l'astronaute le plus proche, en passages ouverts
// (les portes bloquent ; le robot ne compte pas).
// Portes fragiles (Expert) : les Gloups comptent comme s'il n'y avait pas de portes.
function crewDist(s) {
  const fr = s.rules && s.rules.fragile;
  const d = Array(MODS.length).fill(Infinity), q = [];
  for (const t of targets(s)) if (d[s.pos[t]] !== 0) { d[s.pos[t]] = 0; q.push(s.pos[t]); }
  while (q.length) { const m = q.shift(); for (const { m: o, e } of ADJ[m]) if (d[o] === Infinity && (fr || !doorOn(s, e))) { d[o] = d[m] + 1; q.push(o); } }
  return d;
}
// Un pas de Gloup : vers un module voisin qui le rapproche de l'astronaute le plus proche.
// S'il y en a plusieurs : le plus haut, puis le plus à gauche (ordre de lecture = indice).
function gloupNext(s, gi, d) {
  d = d || crewDist(s);
  const from = s.gl[gi], bd = d[from], fr = s.rules && s.rules.fragile;
  if (bd === 0 || bd === Infinity) return null;
  // Portes fragiles : à égalité, le Gloup préfère un passage ouvert.
  let best = null;
  for (const { m, e } of ADJ[from]) {
    if (d[m] !== bd - 1) continue;
    const door = doorOn(s, e);
    if (door && !fr) continue;
    if (!best || (best.door && !door) || (best.door === door && m < best.to)) best = { to: m, e, door, dist: bd };
  }
  return best;
}
function gloupStep(s, gi, ev, d) {
  const nx = gloupNext(s, gi, d); if (!nx) return;
  if (nx.door) {   // la porte saute, le Gloup reste sur place
    if (doorOn(s, nx.e)) { s.doors.splice(s.doors.indexOf(nx.e), 1); ev.push({ k: 'break', id: s.gid[gi], e: nx.e, from: s.gl[gi] }); }
    return;
  }
  ev.push({ k: 'move', id: s.gid[gi], from: s.gl[gi], to: nx.to });
  s.gl[gi] = nx.to;
}
function applyBottom(s, card, ev) {
  // Les astronautes ne bougent pas pendant que les Gloups jouent : les distances restent valables.
  const d = crewDist(s);
  if (card.mv === 'one') {
    // Le Gloup le plus proche d'un astronaute ; à égalité, le plus haut puis le plus à gauche.
    let best = -1;
    s.gl.forEach((m, gi) => { if (gloupNext(s, gi, d) && (best < 0 || d[m] < d[s.gl[best]] || (d[m] === d[s.gl[best]] && m < s.gl[best]))) best = gi; });
    if (best >= 0) gloupStep(s, best, ev, d);
  } else if (card.mv === 'all') {
    // Chaque Gloup fait un pas ; l'ordre ne change rien.
    for (let gi = 0; gi < s.gl.length; gi++) gloupStep(s, gi, ev, d);
  }
  for (const v of card.sp) spawn(s, v, ev);
}
function addGloup(s, v) { s.gl.push(v); s.gid.push(s.nid++); }
function spawn(s, v, ev) { addGloup(s, v); ev.push({ k: 'spawn', id: s.gid[s.gid.length - 1], to: v }); }
function nextVent(s) { return VENTS[s.vi++ % VENTS.length]; }
const peekVent = s => VENTS[s.vi % VENTS.length];
// Ce que feraient les Gloups avec ces cartes (rangée), sur une copie de l'état.
function preview(s, ris) {
  const t = clone(s), ev = [];
  for (const ri of ris) applyBottom(t, t.cards[t.row[ri]], ev);
  return { ev, state: t };
}
function won(s) {
  return remaining(s).length === 0 && s.pos.every(p => p === HANGAR) && !gloupAt(s, HANGAR);
}
// Fin de manche sans tirer la rangée suivante (utilisé aussi par l'IA).
function resolveEnd(s) {
  const ev = [], R = s.rules || {};
  if (!R.late && won(s)) { s.over = 'win'; s.ev = ev; return ev; }
  for (const ri of leftovers(s)) applyBottom(s, s.cards[s.row[ri]], ev);
  // Expert : les Gloups ne dorment jamais (le plus proche fait un pas à chaque manche).
  if (R.awake) applyBottom(s, { mv: 'one', sp: [] }, ev);
  // À chaque manche, de nouveaux Gloups sortent des bouches d'aération, à tour de rôle.
  for (let i = 0; i < s.tick; i++) spawn(s, nextVent(s), ev);
  englueAll(s, ev);
  s.ev = ev;
  // Expert : on ne décolle qu'après le jeu des Gloups.
  if (R.late && won(s)) { s.over = 'win'; return ev; }
  if (s.gl.length >= s.max) s.over = 'lose';
  return ev;
}
function finishManche(s, rng) {
  resolveEnd(s);
  s.disc.push(...s.row);
  if (s.over) { s.phase = 'over'; return; }
  startManche(s, rng || Math.random);
}

function clone(s) {
  return Object.assign({}, s, {
    pos: s.pos.slice(), carry: s.carry.map(c => c.slice()), floor: s.floor.map(c => c.slice()), doors: s.doors.slice(), gl: s.gl.slice(), gid: s.gid.slice(),
    got: s.got.slice(), deck: s.deck.slice(), disc: s.disc.slice(), row: s.row.slice(),
    assign: s.assign.slice(), done: s.done.slice(), act: s.act ? Object.assign({}, s.act, { path: s.act.path.slice() }) : null,
    ev: [], log: [],
  });
}

const API = {
  MODS, EDGES, ADJ, START, HANGAR, VENTS, PIECES, PIECE, SRC, ROLES, ROLE_KEYS, LEVELS, START_GLOUPS, TOPS, BOTS, COMP, MAXDOORS,
  makeCards, shuffle, seeded, cap, isRobot, gloupAt, doorOn, remaining, gDist, aDist, targets,
  newGame, startManche, setAssign, allAssigned, leftovers, confirmChoice,
  begin, moveTargets, moveTo, canTake, take, canPick, pick, drop, openOptions, openDoor, oldestDoorIfFull, backToChoose, canGive, give, doorOptions, closeDoor, ejectOptions, eject, endAct,
  gloupNext, crewDist, applyBottom, peekVent, preview, won, resolveEnd, finishManche, clone,
};
if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.G = API;
})(this);
