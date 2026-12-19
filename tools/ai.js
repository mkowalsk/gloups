// Équipe automatique pour les simulations : choisit la carte laissée aux Gloups,
// puis répartit les autres cartes et joue les astronautes un par un, de façon gloutonne,
// en évaluant chaque coup après la résolution de la moitié Gloups.
const G = require('../engine.js');

// Pièces que personne ne porte encore et qui manquent à la navette.
function unfulfilled(s) {
  const r = G.remaining(s);
  for (const c of s.carry) for (const p of c) { const i = r.indexOf(p); if (i >= 0) r.splice(i, 1); }
  return r;
}
// Prises automatiques : lâcher les pièces en trop, prendre ce qui manque à la source.
function autoTake(s) {
  const a = s.act.a;
  const r = G.remaining(s);
  for (let b = 0; b < s.n; b++) if (b !== a) for (const p of s.carry[b]) { const i = r.indexOf(p); if (i >= 0) r.splice(i, 1); }
  const c = s.carry[a];
  for (let i = c.length - 1; i >= 0; i--) { const k = r.indexOf(c[i]); if (k >= 0) r.splice(k, 1); else G.drop(s, i); }
  const fl = s.floor[s.pos[a]];
  for (let k = fl.length - 1; k >= 0; k--) if (unfulfilled(s).indexOf(fl[k]) >= 0 && G.canPick(s, k)) G.pick(s, k);
  for (const p of G.PIECES) if (s.pos[a] === G.SRC[p]) {
    let want = unfulfilled(s).filter(x => x === p).length;
    while (want-- > 0 && G.canTake(s, p)) G.take(s, p);
  }
}
const key = s => s.pos.join() + '|' + s.carry.map(c => c.slice().sort().join('')).join('/') + '|' + s.got.length + '|' + s.floor.map(f => f.join('')).join(',');

// Tous les coups possibles de l'astronaute actif (fin de tour comprise : act encore ouvert).
function plans(s0) {
  const seen = new Map();
  const rec = t => {
    autoTake(t);
    const k = key(t); if (!seen.has(k)) seen.set(k, t);
    for (const m of G.moveTargets(t)) { const u = G.clone(t); G.moveTo(u, m); rec(u); }
  };
  rec(G.clone(s0));
  const out = [];
  for (const t of seen.values()) {
    let opts = [t];
    // Éjecter
    if (t.act.eject) for (const gi of G.ejectOptions(t)) { const u = G.clone(t); G.eject(u, gi); opts.push(u); }
    // Portes (carte, ou ingénieure si un Gloup est à 2 modules ou moins)
    const near = t.gl.some(g => G.gDist(t, t.pos[t.act.a])[g] <= 2);
    if (t.act.door || (t.act.idoor && near)) {
      const more = [];
      for (const o of opts) for (const e of G.doorOptions(o)) { const u = G.clone(o); G.closeDoor(u, e); more.push(u); }
      opts = opts.concat(more);
    }
    // Donner (même module, ou tube) : tout ce qu'on peut à un autre astronaute
    const more = [];
    for (const o of opts) for (let b = 0; b < o.n; b++) if (G.canGive(o, b)) {
      const u = G.clone(o); while (G.canGive(u, b) && u.carry[u.act.a].length) G.give(u, b, 0);
      more.push(u);
    }
    out.push(...opts, ...more);
  }
  return out;
}

const W = { rem: 120, carried: 60, gloup: 30, nearMax: 80, dist: 8, danger1: 35, danger2: 10, hangarGloup: 40 };

function V(s) {
  if (s.over === 'win') return 1e6 - 1000 * s.manche;
  if (s.over === 'lose') return -1e6;
  const rem = G.remaining(s), r2 = rem.slice();
  let v = -W.rem * rem.length;
  const useful = Array(s.n).fill(false);
  for (let a = 0; a < s.n; a++) for (const p of s.carry[a]) { const i = r2.indexOf(p); if (i >= 0) { r2.splice(i, 1); v += W.carried; useful[a] = true; } }
  v -= W.gloup * s.gl.length;
  if (s.gl.length >= s.max - 1) v -= W.nearMax;
  const unf = r2;
  for (let a = 0; a < s.n; a++) {
    const d = G.aDist(s, a, s.pos[a]);
    let goal;
    if (useful[a] || !unf.length) goal = d[G.HANGAR];
    else goal = Math.min(...unf.map(p => Math.min(d[G.SRC[p]], ...s.floor.map((f, m) => f.indexOf(p) >= 0 ? d[m] : Infinity))));
    v -= W.dist * Math.min(goal, 10);
    if (!G.isRobot(s, a) && s.gl.length) {
      const gd = G.gDist(s, s.pos[a]);
      const m = Math.min(...s.gl.map(g => gd[g]));
      if (m <= 1) v -= W.danger1; else if (m === 2) v -= W.danger2;
    }
  }
  if (!rem.length && G.gloupAt(s, G.HANGAR)) v -= W.hangarGloup;
  return v;
}

function combos(R, k) {
  const out = [];
  const rec = (i, acc) => { if (acc.length === k) { out.push(acc.slice()); return; } for (let j = i; j < R; j++) { acc.push(j); rec(j + 1, acc); acc.pop(); } };
  rec(0, []); return out;
}

// Évalue un état en cours de manche : les cartes non encore jouées sont attribuées
// provisoirement, pour que seule la carte laissée soit résolue.
function evalMid(t, leave) {
  const e = G.clone(t);
  const free = e.row.map((_, i) => i).filter(i => e.assign.indexOf(i) < 0 && leave.indexOf(i) < 0);
  for (let a = 0; a < e.n; a++) if (e.assign[a] < 0) e.assign[a] = free.shift();
  e.act = null;
  G.resolveEnd(e);
  return V(e);
}

function playManche(s, rng) {
  const R = s.row.length;
  let best = null, bv = -Infinity;
  for (const leave of combos(R, s.nleft)) {
    let t = G.clone(s); t.phase = 'act';
    const cardsLeft = t.row.map((_, i) => i).filter(i => leave.indexOf(i) < 0);
    while (!t.done.every(Boolean)) {
      let bs = null, bsv = -Infinity, bc = -1;
      for (let a = 0; a < t.n; a++) if (!t.done[a]) for (const c of cardsLeft) {
        const t1 = G.clone(t); t1.assign[a] = c; G.begin(t1, a);
        for (const p of plans(t1)) {
          p.done[a] = true; p.act = null;
          const v = evalMid(p, leave);
          if (v > bsv) { bsv = v; bs = p; bc = c; }
        }
      }
      t = bs; cardsLeft.splice(cardsLeft.indexOf(bc), 1);
    }
    const f = G.clone(t); G.resolveEnd(f); const v = V(f);
    if (v > bv) { bv = v; best = t; }
  }
  G.finishManche(best, rng);
  return best;
}

module.exports = { playManche, V, W, plans, unfulfilled };
