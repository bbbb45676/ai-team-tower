// 大樓外面的戶外區（泳池、公園）。休假的成員會來這裡曬太陽、游泳、坐長椅、散步。
// 戶外可以像房間一樣自己布置：分成幾個「地塊」，上面每個東西都是一件可以單獨擺、搬、刪的目錄物品。這個檔案提供：
//   init(ctx)        ctx：{ THREE, F（furniture.js 的零件工具） }，先叫過才能用 ITEMS 的 parts()
//   ITEMS            目錄：[{ id（都是 out- 開頭）, name, c（預設顏色）, tint:false（不能換色）, tags, out:true, price, parts(c, env), spots?, edge?, lay? }]
//                      parts(c, env)：這件東西的零件 [{ g, m, p, r, s, k }]，在原點做好（地面 y=0、佔地中心在原點、正面朝 +z）；幾何有 position／normal／color，不要改它的內容。
//                        k 是材質種類（m 一般、g 亮面、c 金屬、w 半透明的水、e 不受光）：w、e 不投影子，e 不接影子，w 要晚一點畫（renderOrder 2）；材質的 userData.kkOut 也記著 k。
//                      spots：成員用這件東西的位置（物品自己的座標，ry=0 時）{ x, z, face, act, text, y, kind }
//                      edge:'front'：前緣的「剖面」（泳池、錦鯉池），只能貼著地面前緣——原點的 z 就是地面前緣，所以要擺在 z = z1，只能沿 x 移動
//                      lay：平貼地面的薄東西，照這個地面高度做的（草地 0、池畔地磚 0.06）；擺到另一種地面上時可以把它墊高／放低這個差距
//   plots(z0, z1)    地塊：[{ id, name, x0, x1, items: [{ kind, x, z, ry, c? }], walk }]，items 是預設的擺法（戶外座標：x 從左緣 0 到 OW，z 從後面 z0 到前面 z1）
//   build(ctx)       把戶外區加進場景，回傳成員可以去的點 { spots, walk }。ctx.items 有值時只蓋「底」（地面、樹籬、柵欄），spots 是空的。
//     spots：{ x, z, face, act, text, y, kind }，act 是動作（lie 躺、swim 游泳、bench 坐長椅、sit 坐、coffee 喝東西、yoga、stroll…），y 是身體抬高多少
//     walk：散步會依序走過的點
//     ctx：{ THREE, F, X(dx)（戶外區左緣起算的 x）, group（戶外的群組）, z0, z1（地面前後範圍）, items? }
//   vegetation(ctx, items)  大樓旁邊、屋頂、房間裡的樹和盆栽
// 做法：每件東西用頂點上色、依材質併成少數幾個網格，所以畫面負擔很小。
// 鏡頭幾乎是從正前方看，所以高度、輪廓最重要；泳池、池塘在前緣做成「剖面」，看得到水裡。
export const OW = 22; // 戶外區的寬度（從大樓右邊的草地往右延伸）

let T = null, F = null; // three、家具零件工具（init／build 時帶進來）
const GEO = new Map(), MATS = {};
let BUILT = null; // 做好的網格資料（只做一次，大樓重蓋時直接拿來用）：底、預設的東西
const TAU = Math.PI * 2, HP = Math.PI / 2;
const geo = (k, f) => { let g = GEO.get(k); if (!g) GEO.set(k, g = f()); return g; };

/* ---------- 基本形狀（都有快取，不要改動內容） ---------- */
const bx = (w, h, d) => geo(`b${w}_${h}_${d}`, () => new T.BoxGeometry(w, h, d));
const rb = (w, h, d, r = 0.04) => F.rb(w, h, d, r);
// 效能：圓的東西少切幾刀（8 以下是故意的形狀，不動）；大樓裡每棟上百棵樹、盆栽，差很多
const seg = n => n <= 8 ? n : Math.max(8, 2 * Math.round(n / 3)); // 保持偶數，左右才對稱
const cy = (a, b, h, n = 16) => geo(`c${a}_${b}_${h}_${n}`, () => new T.CylinderGeometry(a, b, h, seg(n)));
const cyU = (n = 8) => cy(1, 1, 1, n);
const sp = (r = 1, a = 18, b = 12) => geo(`s${r}_${a}_${b}`, () => new T.SphereGeometry(r, seg(a), Math.max(6, seg(b))));
const dome = (r, a = 18, b = 8) => geo(`d${r}_${a}_${b}`, () => new T.SphereGeometry(r, seg(a), b, 0, TAU, 0, HP));
const tor = (R, r, a = 10, b = 28, arc = TAU) => geo(`o${R}_${r}_${a}_${b}_${arc}`, () => new T.TorusGeometry(R, r, seg(a), seg(b), arc));
const co = (r, h, n = 16) => geo(`k${r}_${h}_${n}`, () => new T.ConeGeometry(r, h, seg(n)));
const ca = (r, l, n = 12) => geo(`a${r}_${l}_${n}`, () => new T.CapsuleGeometry(r, l, 3, seg(n)));
const halfDisc = (n = 24) => geo(`hd${n}`, () => new T.CylinderGeometry(1, 1, 1, seg(n), 1, false, HP, Math.PI)); // 半圓盤（平的那邊朝前）
// 車床：輪廓 [半徑, 高度] 由下往上寫，外側朝外
const lathe = (k, pts, n = 28) => geo('l' + k + n, () => new T.LatheGeometry(pts.map(p => new T.Vector2(p[0], p[1])), seg(n)));
const curve = pts => new T.CatmullRomCurve3(pts.map(p => new T.Vector3(p[0], p[1], p[2])));
// 沿曲線的管子，可以頭粗尾細
const tube = (k, pts, r0, r1 = r0, seg = 20, rs = 8) => geo('t' + k, () => {
  const cv = curve(pts), g = new T.TubeGeometry(cv, seg, 1, rs, false), P = g.attributes.position, c = new T.Vector3(), v = new T.Vector3();
  for (let i = 0; i <= seg; i++) {
    cv.getPointAt(i / seg, c); const r = r0 + (r1 - r0) * i / seg;
    for (let j = 0; j <= rs; j++) { const n = i * (rs + 1) + j; v.fromBufferAttribute(P, n).sub(c).multiplyScalar(r).add(c); P.setXYZ(n, v.x, v.y, v.z); }
  }
  return g;
});
// 平面輪廓拉出一點厚度（剖面用）
const poly = (k, pts, depth) => geo('x' + k, () => { const s = new T.Shape(); pts.forEach((p, i) => i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1])); return new T.ExtrudeGeometry(s, { depth, bevelEnabled: false }); });
// 同一個位置的頂點共用法線（表面才圓滑）
function smooth(g) {
  g.computeVertexNormals();
  const P = g.attributes.position, N = g.attributes.normal, m = new Map(), key = i => `${Math.round(P.getX(i) * 1e4)},${Math.round(P.getY(i) * 1e4)},${Math.round(P.getZ(i) * 1e4)}`;
  for (let i = 0; i < P.count; i++) { const k = key(i); let a = m.get(k); if (!a) m.set(k, a = [0, 0, 0]); a[0] += N.getX(i); a[1] += N.getY(i); a[2] += N.getZ(i); }
  for (let i = 0; i < P.count; i++) { const a = m.get(key(i)), l = Math.hypot(a[0], a[1], a[2]) || 1; N.setXYZ(i, a[0] / l, a[1] / l, a[2] / l); }
  return g;
}
// 有點不規則的圓球（樹葉團、灌木、石頭）
const blob = (seed = 0, d = 3) => geo(`bl${seed}_${d}`, () => {
  const g = new T.IcosahedronGeometry(1, d), P = g.attributes.position, v = new T.Vector3();
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i).normalize();
    const n = 1 + 0.085 * Math.sin(v.x * 3.1 + seed * 1.7) * Math.cos(v.y * 2.7 + seed) + 0.065 * Math.sin(v.z * 4.3 + seed * 2.3 + v.x * 1.9);
    P.setXYZ(i, v.x * n, v.y * n, v.z * n);
  }
  return smooth(g);
});
// 一片彎彎的葉子：從原點往 +z 伸出去，越遠越垂，中間有一條稜
const leaf = (len, w, droop, n = 8) => geo(`lf${len}_${w}_${droop}_${n}`, () => {
  const rows = [], pos = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, wd = w * Math.max(0.05, Math.sin(Math.PI * Math.pow(t, 0.7))), y = -droop * len * t * t, z = len * t * (1 - 0.15 * droop * t);
    rows.push([[-wd, y - wd * 0.35, z], [0, y, z], [wd, y - wd * 0.35, z]]);
  }
  const tri = (a, b, c) => pos.push(...a, ...b, ...c), dn = p => [p[0], p[1] - 0.008, p[2]];
  for (let i = 0; i < n; i++) for (let s = 0; s < 2; s++) {
    const A = rows[i][s], B = rows[i][s + 1], C = rows[i + 1][s], D = rows[i + 1][s + 1];
    tri(A, C, B); tri(B, C, D); tri(dn(A), dn(B), dn(C)); tri(dn(B), dn(D), dn(C));
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  return smooth(g);
});
const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

/* ---------- 材質：一般、亮面、金屬、水（半透明）、不受光（水的剖面、燈） ---------- */
const mat = k => MATS[k] || (MATS[k] = tag(k, ({
  m: () => new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.74, metalness: 0, envMapIntensity: 0.35 }),
  g: () => new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0, envMapIntensity: 0.55 }),
  c: () => new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.26, metalness: 0.6, envMapIntensity: 1 }),
  w: () => new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0, transparent: true, opacity: 0.8, envMapIntensity: 0.7 }),
  e: () => new T.MeshBasicMaterial({ vertexColors: true }),
})[k]()));
const tag = (k, m) => { m.userData.kkOut = k; return m; };

/* ---------- 收集零件：put() 把一個形狀擺好、上色，最後依材質併成一個網格 ---------- */
function batcher() {
  const bk = {}, stack = [new T.Matrix4()];
  const m = new T.Matrix4(), nm = new T.Matrix3(), v = new T.Vector3(), q = new T.Quaternion(), e = new T.Euler(), sv = new T.Vector3(), c1 = new T.Color(), c2 = new T.Color();
  // o：r 旋轉、s 縮放、q 四元數、k 材質、c2 底部顏色（上下漸層）、st [幾條, 其他顏色…]（條紋）、sv 條紋沿另一個方向
  const put = (g, col, x = 0, y = 0, z = 0, o = {}) => {
    const s = o.s == null ? [1, 1, 1] : typeof o.s === 'number' ? [o.s, o.s, o.s] : o.s;
    if (o.q) q.copy(o.q); else { const r = o.r || [0, 0, 0]; q.setFromEuler(e.set(r[0], r[1], r[2])); }
    m.compose(v.set(x, y, z), q, sv.set(s[0], s[1], s[2])).premultiply(stack[stack.length - 1]);
    nm.getNormalMatrix(m);
    const b = bk[o.k || 'm'] || (bk[o.k || 'm'] = { p: [], n: [], c: [] });
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, ix = g.index, cnt = ix ? ix.count : P.count, st = b.p.length;
    let y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < cnt; i++) {
      const j = ix ? ix.getX(i) : i;
      v.fromBufferAttribute(P, j).applyMatrix4(m); b.p.push(v.x, v.y, v.z); if (v.y < y0) y0 = v.y; if (v.y > y1) y1 = v.y;
      v.fromBufferAttribute(N, j).applyMatrix3(nm).normalize(); b.n.push(v.x, v.y, v.z);
    }
    if (o.st && U) { // 條紋：每個三角形整片同色，邊界才清楚
      const n = o.st[0], list = [col, ...o.st.slice(1)].map(h => new T.Color(h));
      for (let i = 0; i < cnt; i += 3) {
        let u = 0; for (let k = 0; k < 3; k++) { const j = ix ? ix.getX(i + k) : i + k; u += o.sv ? U.getY(j) : U.getX(j); }
        const c = list[Math.floor(u / 3 * n + 1e-4) % list.length];
        for (let k = 0; k < 3; k++) b.c.push(c.r, c.g, c.b);
      }
    } else if (o.c2) {
      c1.set(col); c2.set(o.c2); const d = (y1 - y0) || 1;
      for (let i = 0; i < cnt; i++) { const t = (b.p[st + i * 3 + 1] - y0) / d; b.c.push(c2.r + (c1.r - c2.r) * t, c2.g + (c1.g - c2.g) * t, c2.b + (c1.b - c2.b) * t); }
    } else { c1.set(col); for (let i = 0; i < cnt; i++) b.c.push(c1.r, c1.g, c1.b); }
  };
  // 一組東西一起移動、轉向、縮放
  const xf = (p, r, fn, s = 1) => {
    const mm = new T.Matrix4().compose(new T.Vector3(p[0], p[1], p[2]), new T.Quaternion().setFromEuler(new T.Euler(r[0], r[1], r[2])), new T.Vector3(s, s, s));
    stack.push(stack[stack.length - 1].clone().multiply(mm)); fn(); stack.pop();
  };
  const at = (x, z, ry, fn, y = 0, s = 1) => xf([x, y, z], [0, ry, 0], fn, s);
  // 兩點之間的圓棍
  const UP = new T.Vector3(0, 1, 0), d = new T.Vector3(), qd = new T.Quaternion();
  const rod = (col, a, b, r = 0.02, o = {}) => {
    d.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const L = d.length(); qd.setFromUnitVectors(UP, d.normalize());
    put(cyU(o.n || 8), col, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, { q: qd, s: [r, L, r], k: o.k });
  };
  const done = () => Object.entries(bk).map(([k, b]) => {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(b.n, 3)); g.setAttribute('color', new T.Float32BufferAttribute(b.c, 3));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return { k, g, tris: b.p.length / 9 };
  });
  return { put, xf, at, rod, done };
}

/* ---------- 顏色 ---------- */
const W = '#fffaf3', WOOD = '#e3b584', WOOD2 = '#c99664', DARK = '#4f4c66', STONE = '#efe9dc', STONE2 = '#d6cdbd';
const CORAL = '#ff8a73', PINK = '#ff9db8', YEL = '#ffd166', SKY = '#7cc8f5', MINT = '#9fe3cb', LAV = '#b8a4ff', AQUA = '#49c5e8';
const G1 = '#9bdc7c', G2 = '#74c365', G3 = '#55a955', G4 = '#3f8f52';
const qz = (tx, ty, tz) => new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, 1), new T.Vector3(tx, ty, tz).normalize());

/* ================= 植物、小東西的做法（戶外區、大樓旁邊的樹和盆栽共用） ================= */
function kit({ put, xf, at, rod }, R) {
  // 花：0 小雛菊、1 鬱金香、2 薰衣草（花朵稍微朝前，正面才看得到）
  const flower = (x, z, kind, col, h = 0.2 + R() * 0.1) => at(x, z, 0, () => {
    put(cyU(5), '#63ad5a', 0, h / 2, 0, { s: [0.009, h, 0.009] });
    put(sp(1, 6, 4), '#7cc46f', 0.035, h * 0.4, 0, { s: [0.04, 0.012, 0.022], r: [0, 0, 0.5] });
    if (kind === 0) xf([0, h, 0], [0.95, (R() - 0.5) * 0.9, 0], () => {
      for (let k = 0; k < 6; k++) { const a = k * TAU / 6; put(sp(1, 6, 4), col, Math.sin(a) * 0.042, 0.004, Math.cos(a) * 0.042, { s: [0.027, 0.012, 0.027] }); }
      put(sp(1, 8, 6), '#ffd166', 0, 0.012, 0, { s: [0.024, 0.02, 0.024] });
    });
    else if (kind === 1) { put(sp(1, 8, 6), col, 0, h + 0.035, 0, { s: [0.042, 0.058, 0.042], c2: F.shade(col, 0.82) }); put(co(0.02, 0.04, 5), F.tint(col, 0.25), 0, h + 0.095, 0); }
    else for (let k = 0; k < 4; k++) put(sp(1, 6, 4), k % 2 ? F.tint(col, 0.2) : col, (k % 2 ? 0.008 : -0.008), h - 0.03 + k * 0.036, 0, { s: 0.028 - k * 0.004 });
  });
  const FC = [PINK, YEL, LAV, CORAL, W, '#ffb3cf'];
  const flowers = (x, z, n, rx = 0.3, rz = 0.15) => { for (let i = 0; i < n; i++) flower(x + (R() - 0.5) * 2 * rx, z + (R() - 0.5) * 2 * rz, Math.floor(R() * 3), FC[Math.floor(R() * FC.length)]); };
  // 草叢
  const tuft = (x, z, s = 1) => at(x, z, R() * TAU, () => { for (let k = 0; k < 5; k++) put(co(0.022, 0.2, 4), [G1, G2, G3][k % 3], (k - 2) * 0.028, 0.09, (R() - 0.5) * 0.04, { r: [(R() - 0.5) * 0.5, 0, -(k - 2) * 0.2] }); }, 0, s);
  // 灌木：幾團葉子，可以開花
  const bush = (x, z, s = 1, bloom = null, c = G2, c2 = G4) => at(x, z, R() * TAU, () => {
    [[0, 0.2, 0, 0.3], [-0.26, 0.15, 0.05, 0.22], [0.27, 0.16, -0.04, 0.23], [0.06, 0.34, 0.02, 0.2], [-0.1, 0.14, 0.2, 0.2]].forEach(([bx_, by, bz, r], i) => {
      put(blob(i % 3, 3), i === 3 ? F.tint(c, 0.18) : c, bx_, by, bz, { s: [r, r * 0.9, r], c2, r: [0, i, 0] });
      if (bloom) for (let k = 0; k < 3; k++) { const a = R() * TAU, u = 0.2 + R() * 0.9; put(sp(1, 6, 4), bloom, bx_ + Math.sin(a) * Math.sin(u) * r, by + Math.cos(u) * r * 0.9, bz + Math.cos(a) * Math.sin(u) * r, { s: 0.03 }); }
    });
  }, 0, s);
  // 石頭
  const rock = (x, z, s = 0.15, seed = 0) => put(blob(seed % 3, 2), '#d9d3c8', x, s * 0.45, z, { s: [s, s * 0.62, s * 0.8], r: [0, seed * 1.3, 0], c2: '#a9a195' });
  // 香菇
  const shroom = (x, z, s = 1, c = CORAL) => at(x, z, R() * TAU, () => {
    put(cy(0.028, 0.04, 0.1, 8), '#fff3df', 0, 0.05, 0);
    put(dome(0.085, 14, 6), c, 0, 0.085, 0, { s: [1, 0.8, 1], c2: F.shade(c, 0.85) }); put(cy(0.08, 0.085, 0.012, 14), '#fff3df', 0, 0.083, 0);
    for (let k = 0; k < 4; k++) { const a = k * 1.7; put(sp(1, 6, 4), W, Math.sin(a) * 0.045, 0.133, Math.cos(a) * 0.045, { s: [0.014, 0.008, 0.014] }); }
  }, 0, s);
  // 小鳥（面向 +z）
  const bird = (x, y, z, col, ry = HP) => xf([x, y, z], [0, ry, 0], () => {
    put(sp(1, 12, 8), col, 0, 0.06, 0, { s: [0.055, 0.05, 0.075] }); put(sp(1, 12, 8), W, 0, 0.048, 0.022, { s: [0.042, 0.036, 0.05] });
    put(sp(1, 10, 8), col, 0, 0.115, 0.05, { s: 0.04 }); put(co(0.013, 0.035, 6), '#ffb347', 0, 0.112, 0.098, { r: [HP, 0, 0] });
    for (const s of [-1, 1]) { put(sp(1, 6, 4), '#3a3848', s * 0.024, 0.125, 0.078, { s: 0.008 }); put(sp(1, 8, 6), F.shade(col, 0.82), s * 0.05, 0.065, -0.01, { s: [0.012, 0.03, 0.05] }); }
    put(rb(0.03, 0.008, 0.08, 0.003), F.shade(col, 0.8), 0, 0.075, -0.09, { r: [0.5, 0, 0] });
  });
  // 蝴蝶
  const butterfly = (x, y, z, col) => xf([x, y, z], [0.4, 0.5 + R(), 0], () => {
    put(ca(0.006, 0.04, 6), DARK, 0, 0, 0, { r: [HP, 0, 0] });
    for (const s of [-1, 1]) { put(sp(1, 8, 6), col, s * 0.036, 0.016, 0.012, { s: [0.036, 0.004, 0.03], r: [0, 0, s * 0.75] }); put(sp(1, 8, 6), F.tint(col, 0.45), s * 0.028, 0.012, -0.024, { s: [0.024, 0.004, 0.02], r: [0, 0, s * 0.75] }); }
  });
  // 飲料杯
  const drink = (x, y, z, col, top = YEL) => {
    put(cy(0.042, 0.03, 0.12, 12), col, x, y + 0.06, z, { k: 'g', c2: F.tint(col, 0.35) }); put(cy(0.044, 0.044, 0.01, 12), W, x, y + 0.122, z);
    rod(CORAL, [x + 0.01, y + 0.06, z], [x + 0.04, y + 0.2, z + 0.01], 0.006, { n: 5 }); put(cy(0.03, 0.03, 0.008, 10), top, x - 0.035, y + 0.13, z, { r: [0, 0, HP] });
  };
  // 盆栽：陶盆＋往上長的大葉子
  const potBase = (c, c2) => { put(lathe('pot', [[0.14, 0], [0.2, 0.3], [0.22, 0.3], [0.22, 0.36], [0.17, 0.36], [0.16, 0.3]], 16), c, 0, 0, 0, { c2 }); put(cy(0.17, 0.17, 0.02, 14), '#7a5a44', 0, 0.31, 0); };
  const pot = (x, z, s = 1, n = 7, c = '#f0a37f', c2 = '#d98a68') => at(x, z, R() * TAU, () => {
    potBase(c, c2);
    for (let k = 0; k < n; k++) xf([0, 0.3, 0], [0, k * TAU / n + R() * 0.3, 0], () => xf([0, 0, 0.02], [-1.25 + (k % 3) * 0.28, 0, 0], () => put(leaf(0.75 + (k % 2) * 0.2, 0.13, 0.28), k % 2 ? G2 : '#63b96a', 0, 0, 0, { c2: G4 })));
  }, 0, s);
  // 室內、屋頂的盆栽（大約 1 高）：0 大葉子、1 圓球小樹、2 直直的劍葉、3 大圓葉
  const potted = (v, s, c, c2) => {
    if (v === 0) return pot(0, 0, s * 0.85, 7, c, c2);
    at(0, 0, R() * TAU, () => {
      potBase(c, c2);
      if (v === 1) {
        put(cy(0.024, 0.034, 0.36, 8), '#9a7150', 0, 0.5, 0);
        put(blob(0, 4), G2, 0, 0.84, 0, { s: 0.25, c2: G4 }); put(blob(1, 3), G1, 0.11, 0.97, 0.09, { s: 0.13, c2: G2 }); put(blob(2, 3), G2, -0.14, 0.77, 0.1, { s: 0.15, c2: G4 }); put(blob(1, 3), G2, 0.13, 0.74, -0.08, { s: 0.14, c2: G4 });
      } else if (v === 2) {
        for (let k = 0; k < 8; k++) { const a = k * TAU / 8 + R() * 0.4; xf([Math.sin(a) * 0.05, 0.3, Math.cos(a) * 0.05], [0, a, 0], () => xf([0, 0, 0], [-1.48 + R() * 0.2, 0, 0], () => put(leaf(0.55, 0.055, 0.05, 6), k % 2 ? '#5cb364' : '#6cc070', 0, 0, 0, { c2: G4, s: 0.9 + R() * 0.4 }))); }
      } else {
        for (let k = 0; k < 6; k++) {
          const a = k * TAU / 6 + R() * 0.5, h = 0.52 + R() * 0.4, tx = Math.sin(a) * (0.14 + R() * 0.12), tz = Math.cos(a) * (0.14 + R() * 0.12);
          rod('#63ad5a', [0, 0.3, 0], [tx, h, tz], 0.011, { n: 5 }); put(sp(1, 12, 8), k % 2 ? G2 : G3, tx * 1.25, h + 0.02, tz * 1.25, { s: [0.14, 0.018, 0.17], r: [0.75, a, 0], c2: G4 });
        }
      }
    }, 0, s);
  };

  // 樹：圓圓的闊葉樹（一團一團的葉子，上亮下暗）、櫻花樹、尖尖的針葉樹
  const trunk = (k, h, s, c, c2) => {
    put(tube('tr' + k, [[0, -0.05, 0], [0.05 * s, h * 0.25, 0.02], [-0.04 * s, h * 0.45, 0], [0.02 * s, h * 0.66, 0]], 0.14 * s, 0.075 * s, 14, 10), c, 0, 0, 0, { c2 });
    put(lathe('flare', [[0.24, 0], [0.17, 0.07], [0.13, 0.24]], 12), c2, 0, 0, 0, { s });
    for (let k2 = 0; k2 < 4; k2++) { const a = k2 * 1.6 + 0.4; put(sp(1, 8, 6), c2, Math.sin(a) * 0.19 * s, 0.03, Math.cos(a) * 0.19 * s, { s: [0.07 * s, 0.06 * s, 0.15 * s], r: [0, a, 0] }); }
    for (const sx of [-1, 1]) put(tube('br' + k + sx, [[0, h * 0.42, 0], [sx * 0.16 * s, h * 0.52, 0.03], [sx * 0.42 * s, h * 0.64, 0]], 0.05 * s, 0.03 * s, 8, 6), c, 0, 0, 0);
  };
  const CROWN = [[0, 0, 0, 1], [-0.75, -0.15, 0.15, 0.68], [0.78, -0.1, -0.1, 0.7], [-0.36, 0.55, 0.05, 0.7], [0.42, 0.6, -0.05, 0.66], [0.05, 0.2, 0.6, 0.72], [0, 0.95, 0, 0.5], [-0.95, 0.25, -0.2, 0.44], [0.98, 0.3, 0.2, 0.42], [0.32, -0.35, 0.5, 0.5], [-0.42, -0.3, 0.45, 0.5]];
  const roundTree = (k, h, s, pal = [G1, G2, G3, G4], fruit = null) => {
    trunk(k, h, s, '#b08055', '#8a6142');
    const r = 0.74 * s, cy0 = h * 0.74;
    CROWN.forEach(([x, y, z, q], i) => put(blob(i % 3, 5), y > 0.4 ? pal[0] : y > -0.05 ? pal[1] : pal[2], x * r, cy0 + y * r, z * r, { s: [q * r, q * r * 0.92, q * r], r: [0, i * 1.1, 0], c2: pal[3] }));
    [[-0.5, 0.95, 0.4, 0.2], [0.2, 1.3, 0.3, 0.18], [0.7, 0.8, 0.45, 0.17], [-0.1, 0.7, 0.9, 0.2], [-0.95, 0.5, 0.25, 0.15], [0.45, 0.25, 0.95, 0.16]].forEach(([x, y, z, q], i) => put(blob(i % 3, 3), F.tint(pal[0], 0.08), x * r, cy0 + y * r, z * r, { s: q * r * 1.2, c2: pal[1] }));
    if (fruit) for (let i = 0; i < 9; i++) { const a = -1.2 + i * 0.3, y = -0.3 + ((i * 7) % 5) * 0.22; put(sp(0.055, 10, 8), fruit, Math.sin(a) * r * 1.02, cy0 + y * r, Math.cos(a) * r * (0.9 + (i % 2) * 0.2), { k: 'g' }); }
  };
  const SAK = [[0, 0, 0, 0.8], [-0.85, -0.05, 0.1, 0.62], [0.9, 0, -0.05, 0.6], [-0.45, 0.42, 0.1, 0.6], [0.45, 0.46, 0, 0.58], [0, 0.72, 0.05, 0.46], [-1.35, 0.1, 0, 0.4], [1.38, 0.14, 0.1, 0.38], [0.2, 0.05, 0.6, 0.55], [-0.5, -0.12, 0.55, 0.45], [0.9, 0.5, 0.2, 0.3], [-0.95, 0.5, 0.1, 0.32]];
  const cherry = (k, h, s, petals = true) => {
    trunk(k, h, s, '#8f6a5a', '#6f5146');
    const r = 0.7 * s, cy0 = h * 0.78;
    SAK.forEach(([x, y, z, q], i) => put(blob(i % 3, 5), y > 0.35 ? '#ffd3e2' : i % 2 ? '#ffb9d0' : '#ffc6d9', x * r, cy0 + y * r, z * r, { s: [q * r, q * r * 0.85, q * r], r: [0, i * 1.3, 0], c2: '#f58fb3' }));
    for (let i = 0; i < 7; i++) put(blob(i % 3, 2), '#ffe6ee', (R() - 0.5) * 2.2 * r, cy0 + (0.25 + R() * 0.6) * r, (0.3 + R() * 0.5) * r, { s: 0.13 * r, c2: '#ffc6d9' });
    if (petals) for (let i = 0; i < 16; i++) put(cy(1, 1, 1, 6), i % 2 ? '#ffc6d9' : '#ffdbe7', (R() - 0.5) * 2.4 * r, 0.012, (R() - 0.3) * 1.6 * r, { s: [0.035, 0.008, 0.028], r: [0, R() * 3, 0] });
  };
  const TIER = [[0, 0], [0.6, 0], [0.72, 0.06], [0.7, 0.14], [0.4, 0.6], [0.12, 0.95], [0, 1]];
  const pine = (h, s = 1) => {
    put(cy(0.07 * s, 0.1 * s, h * 0.3, 10), '#9a7150', 0, h * 0.15, 0, { c2: '#7a5840' });
    [[0.2, 0.95, '#4a9c78'], [0.38, 0.8, '#55a982'], [0.55, 0.64, '#62b78c'], [0.71, 0.46, '#74c598']].forEach(([y, w, c], i) => put(lathe('tier', TIER, 14), c, (i % 2 ? 0.02 : -0.02) * s, h * y, 0, { s: [w * s * 0.82, h * 0.34, w * s * 0.82], c2: '#357a5f', r: [0, i * 0.7, 0] }));
  };
  return { flower, flowers, FC, tuft, bush, rock, shroom, bird, butterfly, drink, pot, potted, trunk, roundTree, cherry, pine };
}

/* ================= 戶外的東西：一件一件分開（可以單獨擺、搬、刪）。預設怎麼擺寫在 plots() ================= */
// 每件東西都在自己的原點做好：地面是 y=0、佔地的中心在原點、正面朝 +z。
// 下面的做法大多沿用原本場景的座標（方便對照），再用 o 把佔地中心移回原點。
const ZF = 2.25, ZB = -2.4; // 設計這些東西時地面前緣、後緣的 z（大樓深度 3.6）；貼著前緣、後緣的東西靠它換算
const PX0 = 1.7, PX1 = 8.5, PZ0 = 1.05, PXM = (PX0 + PX1) / 2; // 泳池的範圍
const QX = 17.8, QW = 1.18; // 小池塘的中心、半寬
const same = (a, b) => String(a).toLowerCase() === b;
const dk = (c, d, orig, k = 0.85) => same(c, d) ? orig : F.shade(c, k); // 預設顏色用原本配好的深色，換了顏色才用算的

// 泳池（前緣剖面）：池邊石板、白色池壁、由淺到深的水、水面、池緣、扶手、爬梯、漂在水上的玩具
function mkPool({ put, xf, at, rod, R }) {
  const z1 = ZF, ZC = z1 + 0.12;
  // 池邊一圈淺色石板（蓋在地磚上面，高一點點）
  put(bx(PX1 - PX0 + 1.1, 0.03, 0.5), '#e8dac0', PXM, 0.05, PZ0 - 0.38);
  for (const x of [PX0 - 0.38, PX1 + 0.38]) put(bx(0.34, 0.03, z1 - PZ0 + 0.2), '#e8dac0', x, 0.05, (PZ0 + z1) / 2 - 0.1);
  // 剖面：白色池壁、由淺到深的水（左邊淺、有階梯，右邊深）
  const INNER = [[1.7, 0.03], [1.7, -0.16], [2.0, -0.16], [2.0, -0.32], [2.3, -0.32], [2.3, -0.48], [2.6, -0.48], [2.6, -0.62], [4.9, -0.72], [6.1, -1.12], [8.5, -1.12], [8.5, 0.03]];
  const OUTER = [[1.58, 0.03], [1.58, -0.28], [1.88, -0.28], [1.88, -0.44], [2.18, -0.44], [2.18, -0.6], [2.48, -0.6], [2.48, -0.745], [4.93, -0.845], [6.13, -1.245], [8.62, -1.245], [8.62, 0.03]];
  put(poly('shell', OUTER, 0.14), '#f6fcfe', 0, 0, z1 - 0.02, { c2: '#d7eaf1' });
  put(poly('water', INNER, 0.03), '#8be4fb', 0, 0, z1 + 0.105, { k: 'e', c2: '#2b93d4' });
  for (let x = PX0 + 0.06, i = 0; x < PX1 - 0.03; x += 0.1, i++) put(bx(0.085, 0.05, 0.012), i % 2 ? '#43b4e4' : '#bdeefc', x, -0.075, z1 + 0.14, { k: 'e' }); // 水面下的一排馬賽克
  put(bx(PX1 - PX0, 0.022, 0.012), '#f4fdff', PXM, -0.002, z1 + 0.141, { k: 'e' });
  // 水裡的波光、泡泡、沉在池底的潛水圈
  [[3.1, 1.2, -0.24], [3.6, 0.8, -0.5], [4.7, 0.9, -0.4], [5.6, 1.4, -0.22], [6.5, 1.1, -0.58], [7.3, 0.9, -0.33], [6.7, 1.3, -0.88], [2.75, 0.6, -0.36]].forEach(([x, len, y]) => {
    put(tube(`wv${len}`, [0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => [len * i / 8, 0.026 * Math.sin(i * 1.7), 0]), 0.011, 0.011, 16, 5), '#c6f3ff', x, y, z1 + 0.14, { k: 'e' });
  });
  [[6.95, -0.5, 0.03], [7.0, -0.36, 0.022], [6.9, -0.25, 0.028], [7.03, -0.15, 0.018], [3.0, -0.38, 0.022], [3.06, -0.24, 0.016], [5.05, -0.52, 0.02], [5.0, -0.4, 0.014], [8.2, -0.7, 0.024], [8.25, -0.5, 0.016]].forEach(([x, y, r]) => put(sp(1, 8, 6), '#ecfcff', x, y, z1 + 0.145, { s: r, k: 'e' }));
  [[6.75, PINK], [7.3, YEL], [7.8, '#9be28f']].forEach(([x, c], i) => put(tor(0.075, 0.024, 8, 18), c, x, -1.045, z1 + 0.165, { k: 'g', r: [0, 0.3 - i * 0.3, 0] }));
  // 水面、水波（地磚現在鋪滿整片，所以水面要比地磚高一點）
  put(bx(PX1 - PX0, 0.02, ZC - PZ0), '#72d6f5', PXM, 0.06, (PZ0 + ZC) / 2, { k: 'g' });
  for (let i = 0; i < 12; i++) put(rb(0.5 + R() * 0.5, 0.006, 0.035, 0.003), '#c9f4ff', PX0 + 0.6 + R() * (PX1 - PX0 - 1.2), 0.072, PZ0 + 0.12 + R() * (z1 - PZ0 - 0.2), { k: 'g' });
  // 池緣（白色圓邊）
  put(rb(PX1 - PX0 + 0.44, 0.1, 0.22, 0.045), '#fffdf8', PXM, 0.07, PZ0 - 0.11);
  put(rb(PX1 - PX0 + 0.44, 0.1, 0.2, 0.045), '#fffdf8', PXM, 0.07, z1 + 0.06);
  for (const x of [PX0 - 0.11, PX1 + 0.11]) put(rb(0.22, 0.1, z1 - PZ0 + 0.3, 0.045), '#fffdf8', x, 0.07, (PZ0 + z1) / 2);
  // 階梯扶手（左）、爬梯（右）
  for (const z of [1.5, 1.92]) put(tube('rail' + z, [[1.32, 0.04, z], [1.32, 0.6, z], [1.7, 0.66, z], [2.1, 0.36, z], [2.22, 0.02, z]], 0.022, 0.022, 24, 8), '#d8dde4', 0, 0, 0, { k: 'c' });
  for (const z of [1.2, 1.44]) put(tube('lad' + z, [[8.88, 0.04, z], [8.88, 0.62, z], [8.64, 0.76, z], [8.4, 0.6, z], [8.4, 0.0, z]], 0.022, 0.022, 24, 8), '#d8dde4', 0, 0, 0, { k: 'c' });
  for (const y of [0.22, 0.42]) rod('#d8dde4', [8.4, y, 1.2], [8.4, y, 1.44], 0.018, { k: 'c' });
  // 漂在水上的東西：氣墊床、游泳圈、甜甜圈、小鴨、海灘球
  at(4.6, 1.38, 0, () => {
    for (let i = 0; i < 5; i++) put(ca(0.075, 1.15, 10), i % 2 ? W : PINK, 0, 0.1, -0.26 + i * 0.13, { r: [0, 0, HP], k: 'g' });
    put(ca(0.1, 0.42, 10), '#ffc2d6', -0.6, 0.17, 0, { r: [HP, 0, 0], k: 'g' });
  }, 0, 1.25);
  put(tor(0.5, 0.16, 12, 28), CORAL, 6.95, 0.14, 1.55, { r: [HP, 0, 0], k: 'g', st: [14, W] });
  xf([7.95, 0.09, 1.3], [-HP, 0, 0.4], () => { // 甜甜圈泳圈
    put(tor(0.2, 0.085, 10, 24), '#f7c98b', 0, 0, 0, { k: 'g' }); put(tor(0.2, 0.07, 10, 24), '#ff9db8', 0, 0, 0.03, { k: 'g' });
    for (let k = 0; k < 9; k++) { const a = k * 0.7; put(ca(0.008, 0.03, 4), [W, YEL, SKY, MINT][k % 4], Math.cos(a) * (0.17 + (k % 3) * 0.03), Math.sin(a) * (0.17 + (k % 3) * 0.03), 0.1, { r: [0, 0, a * 2] }); }
  });
  at(3.0, 1.22, 0.9, () => { // 黃色小鴨
    put(sp(1, 14, 10), YEL, 0, 0.11, 0, { s: [0.12, 0.09, 0.15], k: 'g' }); put(sp(1, 14, 10), YEL, 0, 0.24, 0.07, { s: 0.085, k: 'g' });
    put(sp(1, 8, 6), '#ff9a4d', 0, 0.225, 0.155, { s: [0.04, 0.018, 0.04], k: 'g' }); put(co(0.04, 0.07, 6), YEL, 0, 0.15, -0.15, { r: [-1.0, 0, 0], k: 'g' });
    for (const s of [-1, 1]) put(sp(1, 6, 4), '#3a3848', s * 0.04, 0.265, 0.13, { s: 0.012 });
  });
  put(sp(0.17, 24, 14), W, 5.35, 0.2, 1.98, { k: 'g', st: [6, CORAL, YEL, W, SKY, MINT], r: [0.5, 0.4, 0.3] });
}
// 跳水板（板子朝 -x 伸出去）
function mkDiving({ put, xf }, c) {
  put(rb(0.5, 0.4, 0.5, 0.06), W, 0, 0.25, 0, { c2: '#e6e0d4' }); put(rb(0.22, 0.2, 0.44, 0.04), W, 0.36, 0.15, 0);
  put(cy(0.05, 0.05, 0.44, 12), '#d8dde4', -0.18, 0.5, 0, { r: [HP, 0, 0], k: 'c' });
  xf([-0.7, 0.58, 0], [0, 0, -0.035], () => {
    put(rb(1.9, 0.055, 0.4, 0.025), c, 0, 0, 0, { c2: dk(c, AQUA, '#2fa9d2', 0.82) });
    for (let i = 0; i < 5; i++) put(bx(0.05, 0.012, 0.36), W, -0.86 + i * 0.13, 0.03, 0);
  });
  for (const z of [-0.23, 0.23]) put(tube('dv' + z, [[0.42, 0.02, z], [0.42, 0.98, z], [0.2, 1.1, z], [-0.1, 0.98, z], [-0.1, 0.6, z]], 0.02, 0.02, 20, 8), '#d8dde4', 0, 0, 0, { k: 'c' });
}
// 滑水道：木頭高台＋一圈一圈的管子（原本的位置剛好繞過走道、掉進泳池；搬開的話出口就停在地面上方）
function mkSlide({ put, at, rod }, c) {
  at(1.1, -1.15, 0, () => {
    for (const [x, z] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) { put(rb(0.09, 3.25, 0.09, 0.03), WOOD, x, 1.625, z, { c2: WOOD2 }); put(rb(0.17, 0.08, 0.17, 0.03), STONE, x, 0.04, z); }
    put(rb(1.12, 0.08, 1.12, 0.03), WOOD, 0, 2.3, 0); put(rb(1.0, 0.05, 1.0, 0.02), WOOD2, 0, 1.15, 0);
    for (const z of [-0.45, 0.45]) { rod(WOOD2, [-0.45, 1.2, z], [0.45, 2.24, z], 0.022); rod(WOOD2, [0.45, 1.2, z], [-0.45, 2.24, z], 0.022); rod(WOOD2, [-0.45, 0.12, z], [0.45, 1.1, z], 0.022); rod(WOOD2, [0.45, 0.12, z], [-0.45, 1.1, z], 0.022); }
    for (const z of [-0.45, 0.45]) { for (const y of [2.62, 2.86]) rod(W, [-0.45, y, z], [0.45, y, z], 0.022); for (let i = 0; i < 5; i++) rod(W, [-0.3 + i * 0.15, 2.34, z], [-0.3 + i * 0.15, 2.86, z], 0.013); }
    put(co(0.95, 0.66, 4), CORAL, 0, 3.6, 0, { r: [0, Math.PI / 4, 0], c2: '#ee6a5c' }); put(rb(1.3, 0.06, 1.3, 0.025), W, 0, 3.27, 0);
    put(sp(0.06, 12, 8), YEL, 0, 3.95, 0); rod(W, [0, 3.9, 0], [0, 4.3, 0], 0.012); put(cy(0.14, 0.14, 0.012, 3), YEL, 0.13, 4.2, 0, { r: [HP, HP, 0] });
    for (const z of [-0.2, 0.2]) rod(WOOD, [-0.92, 0, z], [-0.5, 2.36, z], 0.028); // 爬梯
    for (let i = 1; i < 9; i++) { const t = i / 9; rod(W, [-0.92 + 0.42 * t, 2.36 * t, -0.2], [-0.92 + 0.42 * t, 2.36 * t, 0.2], 0.02); }
  });
  const SL = [[1.5, 2.66, -1.15], [2.2, 2.6, -1.15], [2.95, 2.4, -0.95], [3.35, 2.14, -0.4], [3.2, 1.94, 0.2], [2.8, 1.76, 0.75], [2.6, 1.46, 1.18], [2.68, 1.12, 1.52]], cv = curve(SL);
  put(tube('slide', SL, 0.25, 0.25, 56, 14), c, 0, 0, 0, { k: 'g', st: [14, W] });
  const p0 = cv.getPointAt(0), t0 = cv.getTangentAt(0), p1 = cv.getPointAt(1), t1 = cv.getTangentAt(1), p9 = cv.getPointAt(0.97);
  put(tor(0.26, 0.04, 8, 24), CORAL, p0.x + 0.02, p0.y, p0.z, { q: qz(t0.x, t0.y, t0.z), k: 'g' });
  put(tor(0.26, 0.04, 8, 24), CORAL, p1.x, p1.y, p1.z, { q: qz(t1.x, t1.y, t1.z), k: 'g' });
  put(cy(0.24, 0.24, 0.01, 16), '#b9892f', p9.x, p9.y, p9.z, { q: new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), t1) });
  rod(W, [2.95, 0.04, -0.98], [2.95, 2.16, -0.98], 0.035); put(cy(0.1, 0.12, 0.06, 12), STONE, 2.95, 0.05, -0.98);
  rod(W, [2.22, 0.1, 0.98], [2.5, 1.26, 1.12], 0.03);
}
// 沖澡的地方
function mkShower({ put, R }) {
  put(cy(0.34, 0.36, 0.05, 20), '#cfeaf3', 0, 0.045, 0);
  put(tube('shower', [[0, 0.04, 0], [0, 1.75, 0], [0, 1.96, 0.08], [0, 2.0, 0.3]], 0.024, 0.024, 20, 8), '#d8dde4', 0, 0, 0, { k: 'c' });
  put(cy(0.12, 0.07, 0.05, 14), '#d8dde4', 0, 1.97, 0.32, { k: 'c' });
  put(sp(0.03, 8, 6), CORAL, -0.03, 1.0, 0.03); put(sp(0.03, 8, 6), SKY, 0.03, 1.0, 0.03);
  for (let i = 0; i < 7; i++) put(ca(0.008, 0.04, 4), '#bfeeff', (R() - 0.5) * 0.16, 1.82 - i * 0.2, 0.32 + (R() - 0.5) * 0.12, { k: 'w' });
}
// 躺椅（腳朝 +z）
function mkLounger({ put, xf, at, rod }, c) {
  const c2 = F.shade(c, 0.86);
  at(0, 0, 0, () => {
    for (const [x, z] of [[-0.26, 0.6], [0.26, 0.6], [-0.26, -0.05], [0.26, -0.05]]) put(cy(0.028, 0.02, 0.24, 8), WOOD, x, 0.12, z);
    for (const x of [-0.3, 0.3]) put(rb(0.055, 0.06, 1.3, 0.02), WOOD, x, 0.265, 0.08);
    put(rb(0.58, 0.035, 0.92, 0.015), W, 0, 0.28, 0.27);
    put(rb(0.54, 0.09, 0.9, 0.04), c, 0, 0.34, 0.27, { c2 });
    for (const z of [0.04, 0.5]) put(rb(0.546, 0.094, 0.03, 0.012), W, 0, 0.34, z);
    xf([0, 0.3, -0.16], [-0.95, 0, 0], () => { // 椅背往後躺
      put(rb(0.58, 0.74, 0.035, 0.015), W, 0, 0.37, -0.03); put(rb(0.54, 0.7, 0.085, 0.04), c, 0, 0.38, 0.03, { c2 });
      put(rb(0.546, 0.03, 0.09, 0.012), W, 0, 0.3, 0.03); put(rb(0.4, 0.17, 0.1, 0.05), W, 0, 0.62, 0.09);
    });
    for (const x of [-0.3, 0.3]) { rod(WOOD, [x, 0.02, -0.64], [x, 0.52, -0.5], 0.02); put(cy(0.075, 0.075, 0.04, 14), DARK, x * 1.1, 0.075, -0.6, { r: [0, 0, HP] }); }
  }, 0, 1.12);
}
// 陽傘（傘面的顏色＋白色條紋）
function mkParasol({ put, rod }, a) {
  const b = W;
  put(cy(0.24, 0.27, 0.07, 20), STONE, 0, 0.035, 0, { c2: STONE2 }); put(cy(0.07, 0.09, 0.16, 12), W, 0, 0.15, 0);
  put(cy(0.027, 0.027, 2.1, 10), '#ecd0a8', 0, 1.1, 0);
  put(lathe('par', [[1.22, 1.74], [1.08, 1.88], [0.82, 2.02], [0.5, 2.13], [0.2, 2.2], [0, 2.22]], 16), a, 0, 0, 0, { st: [8, b] });
  put(lathe('parU', [[0, 2.19], [0.5, 2.1], [0.82, 1.99], [1.2, 1.73]], 16), F.shade(a, 0.78), 0, 0, 0, { st: [8, F.shade(b, 0.82)] });
  for (let k = 0; k < 16; k++) { const p = (k + 0.5) * TAU / 16; put(sp(1, 10, 6), (k >> 1) % 2 ? b : a, 1.2 * Math.sin(p), 1.725, 1.2 * Math.cos(p), { r: [0, p, 0], s: [0.21, 0.1, 0.035] }); }
  for (let k = 0; k < 8; k++) { const p = k * TAU / 8; rod(W, [0, 2.15, 0], [1.2 * Math.sin(p), 1.74, 1.2 * Math.cos(p)], 0.011, { n: 5 }); }
  put(sp(0.055, 12, 8), W, 0, 2.26, 0); put(cy(0.05, 0.05, 0.07, 10), W, 0, 1.62, 0);
}
// 小桌：0 放飲料和太陽眼鏡、1 放飲料和書
const mkSideTable = i => ({ put, drink }) => {
  put(lathe('stab', [[0.16, 0], [0.16, 0.03], [0.03, 0.06], [0.03, 0.38], [0.24, 0.4], [0.24, 0.44], [0, 0.44]], 20), W, 0, 0, 0, { c2: '#e9e2d6' });
  drink(-0.08, 0.44, 0.04, i ? '#ffb347' : '#ff8fb1', i ? YEL : '#9be28f');
  if (i) put(rb(0.17, 0.03, 0.22, 0.01), CORAL, 0.08, 0.455, -0.03, { r: [0, 0.4, 0] }); else { for (const s of [-1, 1]) put(cy(0.035, 0.035, 0.008, 12), DARK, 0.09 + s * 0.04, 0.45, 0.06, { r: [0.2, 0, 0] }); }
};
// 拖鞋（一雙，放在地磚上）
function mkFlipflops({ put, at }, c) {
  for (const s of [0, 1]) at(s * 0.13, s * 0.03, 0.3 - s * 0.4, () => { put(rb(0.09, 0.022, 0.21, 0.01), c, 0, 0.07, 0); put(tor(0.035, 0.008, 5, 10, Math.PI), W, 0, 0.075, 0.05, { r: [0, 0, 0] }); });
}
// 兩棵椰子樹之間的曬衣繩：掛毛巾（繩子兩頭原本綁在椰子樹上）
function mkClothesline({ put }) {
  const HZ = ZB + 0.3, A = [6.08, 1.58, HZ + 0.04], Bp = [8.5, 1.52, HZ + 0.08], sag = t => 0.16 * Math.sin(Math.PI * t);
  put(tube('cline', [0, 1, 2, 3, 4, 5, 6].map(i => { const t = i / 6; return [A[0] + (Bp[0] - A[0]) * t, A[1] + (Bp[1] - A[1]) * t - sag(t), A[2] + (Bp[2] - A[2]) * t]; }), 0.008, 0.008, 18, 5), '#fffaf3', 0, 0, 0);
  [[0.16, CORAL, 0.44], [0.36, YEL, 0.52], [0.58, AQUA, 0.4], [0.8, PINK, 0.48]].forEach(([t, c, h], i) => {
    const x = A[0] + (Bp[0] - A[0]) * t, y = A[1] + (Bp[1] - A[1]) * t - sag(t), z = A[2] + (Bp[2] - A[2]) * t;
    put(rb(0.3, h, 0.05, 0.02), c, x, y - h / 2 + 0.02, z, { c2: F.shade(c, 0.85), r: [0, 0, (i % 2 ? 0.04 : -0.04)] }); put(bx(0.302, 0.045, 0.054), W, x, y - h + 0.1, z, { r: [0, 0, (i % 2 ? 0.04 : -0.04)] });
    for (const sx of [-0.1, 0.1]) put(bx(0.02, 0.05, 0.065), WOOD2, x + sx, y + 0.01, z);
  });
}
// 救生員椅
function mkLifeguard({ put, xf, at, rod }, c) {
  at(0, 0, 0, () => {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) rod(W, [sx * 0.44, 0, sz * 0.4], [sx * 0.28, 1.2, sz * 0.26], 0.03);
    for (const y of [0.3, 0.58, 0.86]) { const k = y / 1.2; rod(W, [-0.44 + 0.16 * k, y, 0.4 - 0.14 * k], [0.44 - 0.16 * k, y, 0.4 - 0.14 * k], 0.022); }
    for (const sx of [-1, 1]) rod('#e9e2d6', [sx * 0.42, 0.14, -0.38], [sx * 0.3, 1.05, 0.28], 0.016);
    put(rb(0.66, 0.07, 0.6, 0.03), W, 0, 1.22, 0); put(rb(0.56, 0.06, 0.5, 0.03), c, 0, 1.28, 0.02);
    put(rb(0.64, 0.56, 0.06, 0.03), c, 0, 1.56, -0.27, { r: [-0.1, 0, 0], c2: dk(c, CORAL, '#ee6a5c', 0.87) });
    put(bx(0.26, 0.08, 0.02), W, 0, 1.58, -0.235, { r: [-0.1, 0, 0] }); put(bx(0.08, 0.26, 0.02), W, 0, 1.58, -0.235, { r: [-0.1, 0, 0] });
    for (const sx of [-1, 1]) { rod(W, [sx * 0.32, 1.25, 0.26], [sx * 0.32, 1.48, 0.26], 0.02); rod(W, [sx * 0.32, 1.48, 0.28], [sx * 0.32, 1.48, -0.26], 0.022); rod(W, [sx * 0.34, 1.25, -0.3], [sx * 0.36, 2.52, -0.34], 0.02); }
    xf([0, 2.54, -0.05], [0.16, 0, 0], () => { for (let i = 0; i < 6; i++) put(bx(0.16, 0.045, 0.86), i % 2 ? W : c, -0.4 + i * 0.16, 0, 0); });
    put(tor(0.17, 0.055, 8, 20), c, -0.5, 0.75, 0.3, { r: [0.1, 0.5, 0], k: 'g', st: [8, W] });
    rod(W, [0.36, 2.5, -0.34], [0.36, 2.98, -0.34], 0.012); put(cy(0.13, 0.13, 0.012, 3), YEL, 0.48, 2.89, -0.34, { r: [HP, HP, 0] });
  }, 0, 1.22);
}
// 椰子樹（h 高度、lean 樹頂往旁邊歪多少）
const mkPalm = (h, lean) => ({ put, xf, at, R }) => {
  const pts = [[0, -0.05, 0], [lean * 0.2, h * 0.38, 0], [lean * 0.62, h * 0.74, 0], [lean, h, 0]], cv = curve(pts);
  put(tube(`palm${h}_${lean}`, pts, 0.14, 0.085, 18, 10), '#cfa67a', 0, 0, 0, { c2: '#a37a55' });
  for (let i = 1; i < 10; i++) { const t = i / 10, p = cv.getPointAt(t), tg = cv.getTangentAt(t); put(tor(1, 0.17, 6, 14), '#b58e66', p.x, p.y, p.z, { q: qz(tg.x, tg.y, tg.z), s: (0.14 - 0.055 * t) * 1.03 }); }
  put(sp(1, 12, 8), '#a37a55', 0, 0.03, 0, { s: [0.22, 0.13, 0.22] });
  at(lean, 0, 0, () => {
    for (let k = 0; k < 9; k++) xf([0, 0, 0], [0, k * TAU / 9 + R() * 0.3, 0], () => xf([0, 0, 0.04], [-(0.3 + R() * 0.35), 0, 0], () => put(leaf(1.3, 0.2, 0.42), k % 2 ? '#6cc070' : '#5cb364', 0, 0, 0, { c2: '#3f9a55' })));
    for (let k = 0; k < 5; k++) xf([0, 0.02, 0], [0, k * TAU / 5 + 0.4, 0], () => xf([0, 0, 0.02], [-(0.95 + R() * 0.3), 0, 0], () => put(leaf(0.85, 0.15, 0.25), '#93d97c', 0, 0, 0, { c2: '#5cb364' })));
    for (const [x, z] of [[0.1, 0.07], [-0.09, 0.08], [0.01, -0.1]]) put(sp(0.085, 12, 8), '#8a5d3c', x, -0.11, z, { c2: '#6f4930' });
  }, h);
};
// 冰淇淋果汁亭
function mkKiosk({ put, xf, rod }, c) {
  put(rb(1.5, 0.92, 0.8, 0.05), c, 0, 0.46, 0, { c2: dk(c, MINT, '#7fcfb4', 0.87) }); put(rb(1.54, 0.1, 0.84, 0.03), W, 0, 0.05, 0);
  for (const x of [-0.48, 0, 0.48]) put(rb(0.4, 0.56, 0.03, 0.012), '#d2f5e8', x, 0.5, 0.4);
  put(rb(1.68, 0.07, 0.98, 0.03), '#ecc590', 0, 0.955, 0.02);
  for (const x of [-0.72, 0.72]) { put(cy(0.032, 0.032, 1.05, 8), W, x, 1.51, 0.4); put(cy(0.032, 0.032, 1.25, 8), W, x, 1.61, -0.36); }
  put(rb(1.5, 1.05, 0.05, 0.02), '#d2f5e8', 0, 1.5, -0.38); put(rb(1.1, 0.04, 0.16, 0.012), '#ecc590', 0, 1.58, -0.3);
  [CORAL, YEL, '#9be28f', SKY, LAV].forEach((c, i) => { put(cy(0.04, 0.04, 0.15, 8), c, -0.4 + i * 0.2, 1.675, -0.3, { k: 'g' }); put(cy(0.018, 0.018, 0.05, 6), W, -0.4 + i * 0.2, 1.77, -0.3); });
  put(rb(0.56, 0.3, 0.02, 0.01), DARK, -0.28, 1.28, -0.35); [[YEL, 0.36], [PINK, 0.28], [MINT, 0.4]].forEach(([c, w], i) => put(bx(w, 0.025, 0.006), c, -0.28 - (0.4 - w) / 2, 1.36 - i * 0.08, -0.337));
  xf([0, 2.12, 0.1], [0.26, 0, 0], () => { // 條紋遮陽棚＋波浪邊
    for (let i = 0; i < 9; i++) { put(bx(0.2, 0.05, 1.35), i % 2 ? W : PINK, -0.8 + i * 0.2, 0, 0); put(cy(0.1, 0.1, 0.04, 12), i % 2 ? W : PINK, -0.8 + i * 0.2, -0.03, 0.675, { r: [HP, 0, 0] }); }
  });
  // 屋頂上的大冰淇淋招牌
  put(rb(0.24, 0.12, 0.24, 0.03), W, 0, 2.21, -0.1); put(co(0.21, 0.52, 14), '#edbb72', 0, 2.5, -0.1, { r: [Math.PI, 0, 0], c2: '#d39a50' });
  put(tor(0.2, 0.035, 8, 18), '#f3cc8d', 0, 2.76, -0.1, { r: [HP, 0, 0] });
  put(blob(0, 4), '#ffa9c6', 0, 2.92, -0.1, { s: 0.25, c2: '#ff8fb1' }); put(blob(1, 4), '#fff3cf', 0.03, 3.2, -0.1, { s: 0.2, c2: '#ffe3a3' });
  put(sp(0.065, 12, 8), '#ff5d6c', 0.04, 3.41, -0.1, { k: 'g' }); rod('#7a5a44', [0.04, 3.46, -0.1], [0.09, 3.56, -0.1], 0.007, { n: 5 });
  for (let k = 0; k < 6; k++) put(ca(0.008, 0.03, 4), [YEL, SKY, MINT, W][k % 4], Math.sin(k * 1.1) * 0.17, 3.0 + (k % 3) * 0.05, -0.1 + Math.cos(k * 1.1) * 0.17 + 0.05, { r: [0, 0, k] });
  // 檯面上：果汁桶、杯子、甜筒
  [[-0.52, '#ffb347'], [-0.26, '#ff8fb1']].forEach(([x, c]) => { put(cy(0.09, 0.1, 0.05, 12), W, x, 1.015, 0.1); put(cy(0.085, 0.085, 0.24, 14), c, x, 1.16, 0.1, { k: 'g', c2: F.tint(c, 0.3) }); put(cy(0.095, 0.095, 0.03, 14), W, x, 1.295, 0.1); put(sp(0.025, 8, 6), W, x, 1.325, 0.1); put(cy(0.012, 0.012, 0.05, 6), '#d8dde4', x, 1.03, 0.2, { r: [HP, 0, 0], k: 'c' }); });
  for (let k = 0; k < 3; k++) put(cy(0.045, 0.035, 0.1, 10), k % 2 ? W : PINK, 0.08, 1.04 + k * 0.035, 0.18);
  [['#ffa9c6', 0.36], ['#bff0d8', 0.5], ['#fff3cf', 0.64]].forEach(([c, x]) => { put(co(0.04, 0.13, 10), '#edbb72', x, 1.1, 0.14, { r: [Math.PI, 0, 0] }); put(sp(0.052, 12, 8), c, x, 1.19, 0.14); });
  put(rb(0.4, 0.05, 0.14, 0.02), W, 0.5, 1.015, 0.14);
}
// 冰淇淋立牌（A 字形）
function mkMenuBoard({ put }) {
  for (const s of [-1, 1]) put(rb(0.42, 0.66, 0.03, 0.012), s > 0 ? DARK : WOOD, 0, 0.33, s * 0.1, { r: [s * -0.3, 0, 0] });
  put(co(0.05, 0.12, 8), '#edbb72', 0, 0.36, 0.13, { r: [Math.PI - 0.3, 0, 0] }); put(sp(0.06, 10, 8), PINK, 0, 0.46, 0.15); put(bx(0.26, 0.02, 0.006), YEL, 0, 0.2, 0.19, { r: [-0.3, 0, 0] });
}
// 指路牌（上面停一位小鳥）
function mkSignpost({ put, bird }) {
  put(cy(0.04, 0.05, 1.75, 10), WOOD, 0, 0.875, 0, { c2: WOOD2 }); put(sp(0.06, 10, 8), WOOD2, 0, 1.76, 0); put(cy(0.09, 0.11, 0.06, 10), STONE, 0, 0.03, 0);
  [[1.5, -1, CORAL], [1.25, 1, YEL], [1.0, 1, SKY]].forEach(([y, s, c]) => { put(rb(0.42, 0.17, 0.045, 0.02), c, s * 0.17, y, 0.04); put(cy(0.11, 0.11, 0.045, 3), c, s * 0.41, y, 0.04, { r: [HP, s * HP, 0] }); put(bx(0.24, 0.03, 0.01), W, s * 0.15, y, 0.066); });
  bird(0, 1.8, 0, SKY, HP);
}
// 公園長椅（面向 +z）
function mkBench({ put, xf }, wood) {
  const w2 = F.shade(wood, 0.87);
  for (const x of [-0.96, 0.96]) {
    put(rb(0.055, 0.64, 0.055, 0.02), DARK, x, 0.32, 0.2); xf([x, 0, -0.2], [-0.14, 0, 0], () => put(rb(0.055, 0.94, 0.055, 0.02), DARK, 0, 0.47, 0));
    put(rb(0.05, 0.05, 0.44, 0.02), DARK, x, 0.4, 0); put(rb(0.075, 0.045, 0.54, 0.02), DARK, x, 0.655, 0); put(tor(0.045, 0.02, 8, 14), DARK, x, 0.615, 0.27, { r: [0, HP, 0] });
    for (const z of [0.2, -0.2]) put(sp(1, 8, 6), DARK, x, 0.02, z, { s: [0.045, 0.025, 0.045] });
  }
  [-0.13, -0.03, 0.07, 0.17].forEach((z, i) => put(rb(2.0, 0.035, 0.085, 0.015), i % 2 ? wood : w2, 0, 0.445, z));
  put(rb(0.05, 0.05, 0.44, 0.02), DARK, 0, 0.4, 0); put(rb(0.05, 0.4, 0.05, 0.02), DARK, 0, 0.2, 0.18); put(rb(0.05, 0.4, 0.05, 0.02), DARK, 0, 0.2, -0.2);
  [0.6, 0.72, 0.84].forEach((y, i) => put(rb(2.0, 0.085, 0.03, 0.012), i % 2 ? w2 : wood, 0, y, -0.2 - y * 0.14 + 0.045, { r: [-0.14, 0, 0] }));
}
// 噴水池（後面半圈小花）
function mkFountain({ put, xf, at, flower, FC }) {
  at(0, 0, 0, () => {
    put(cy(1.3, 1.36, 0.06, 40), '#e6dccb', 0, 0.03, 0);
    put(lathe('fb', [[1.02, 0.05], [1.08, 0.14], [1.08, 0.3], [1.15, 0.36], [1.15, 0.42], [1.08, 0.46], [0.94, 0.46], [0.9, 0.4], [0.9, 0.2]], 40), STONE, 0, 0, 0, { c2: STONE2 });
    put(cy(0.91, 0.91, 0.02, 36), '#7fdcf6', 0, 0.37, 0, { k: 'g' });
    put(lathe('fp', [[0.3, 0.2], [0.3, 0.42], [0.22, 0.48], [0.14, 0.6], [0.12, 0.8], [0.18, 0.92], [0.2, 0.97]], 24), STONE, 0, 0, 0, { c2: STONE2 });
    put(lathe('fu', [[0.12, 0.94], [0.4, 1.02], [0.56, 1.12], [0.6, 1.2], [0.56, 1.23], [0.5, 1.17], [0.1, 1.1]], 32), STONE, 0, 0, 0, { c2: STONE2 });
    put(cy(0.52, 0.52, 0.015, 28), '#7fdcf6', 0, 1.185, 0, { k: 'g' });
    put(lathe('ft', [[0.09, 1.1], [0.07, 1.3], [0.12, 1.37], [0.05, 1.45], [0, 1.5]], 16), STONE, 0, 0, 0, { c2: STONE2 });
    put(sp(1, 14, 10), '#e4f8ff', 0, 1.56, 0, { s: [0.1, 0.13, 0.1], k: 'w' });
    for (let k = 0; k < 10; k++) { // 往下流的水、濺起來的水花
      const a = k * TAU / 10;
      xf([0, 0, 0], [0, a, 0], () => { put(tube('fw', [[0, 1.5, 0.04], [0, 1.54, 0.2], [0, 1.4, 0.42], [0, 1.2, 0.5]], 0.02, 0.014, 12, 6), '#d6f5ff', 0, 0, 0, { k: 'w' }); if (k % 2 === 0) put(tube('fw2', [[0, 1.2, 0.57], [0, 1.16, 0.68], [0, 0.85, 0.78], [0, 0.38, 0.8]], 0.022, 0.016, 12, 6), '#d6f5ff', 0, 0, 0, { k: 'w' }); });
      if (k % 2 === 0) { put(tor(0.07, 0.008, 4, 14), '#e4f8ff', Math.sin(a) * 0.8, 0.385, Math.cos(a) * 0.8, { r: [HP, 0, 0], k: 'g' }); put(sp(0.025, 8, 6), W, Math.sin(a) * 0.8, 0.42, Math.cos(a) * 0.8, { k: 'g' }); }
    }
  }, 0, 0.85);
  for (let k = 0; k < 9; k++) { const a = Math.PI * (0.62 + k * 0.095); flower(Math.sin(a) * 1.3, Math.cos(a) * 1.1, k % 3, FC[k % 5]); }
}
// 路燈（掛一盞燈、一籃花）；withBird：燈柱上停一位小鳥
const mkLamp = withBird => ({ put, rod, bird }, C) => {
  put(lathe('lb', [[0.13, 0], [0.13, 0.07], [0.075, 0.14], [0.055, 0.34], [0.04, 0.5]], 14), C, 0, 0, 0);
  put(cy(0.034, 0.04, 1.95, 10), C, 0, 1.3, 0); put(tor(0.05, 0.015, 6, 12), C, 0, 0.55, 0, { r: [HP, 0, 0] }); put(tor(0.045, 0.014, 6, 12), C, 0, 1.9, 0, { r: [HP, 0, 0] });
  put(tube('lbr', [[0, 2.2, 0], [0, 2.42, 0], [0.16, 2.56, 0], [0.34, 2.5, 0], [0.38, 2.4, 0]], 0.022, 0.016, 16, 6), C, 0, 0, 0); put(sp(0.035, 8, 6), C, 0, 2.27, 0);
  put(co(0.13, 0.1, 12), C, 0.38, 2.36, 0); put(sp(0.105, 14, 10), '#fff6cf', 0.38, 2.24, 0, { k: 'e', c2: '#ffe9a6' }); put(cy(0.03, 0.01, 0.05, 8), C, 0.38, 2.12, 0);
  rod(C, [0, 1.92, 0], [-0.3, 1.92, 0], 0.014); rod(C, [-0.28, 1.92, 0], [-0.28, 1.7, 0], 0.006, { n: 5 });
  put(dome(0.11, 12, 6), '#b9825a', -0.28, 1.68, 0, { r: [Math.PI, 0, 0] });
  put(blob(0, 2), G2, -0.28, 1.72, 0, { s: [0.14, 0.09, 0.14], c2: G4 }); for (let k = 0; k < 5; k++) put(sp(1, 6, 4), k % 2 ? PINK : W, -0.28 + Math.sin(k * 1.4) * 0.1, 1.76 + (k % 2) * 0.03, Math.cos(k * 1.4) * 0.1, { s: 0.03 });
  if (withBird) bird(0, 2.6, 0, '#ffb3cf', HP);
};
// 小池塘（前緣剖面：錦鯉、水草）＋蓮葉、蘆葦
function mkPond({ put, xf, at, rod, R, rock }) {
  const z1 = ZF, ZC = z1 + 0.12;
  put(geo('pondS', () => { const s = new T.Shape(); s.moveTo(QX - QW - 0.09, 0.03); s.bezierCurveTo(QX - QW, -0.74, QX + QW, -0.74, QX + QW + 0.09, 0.03); return new T.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: false, curveSegments: 24 }); }), '#cfc7b9', 0, 0, z1 - 0.02, { c2: '#a59c8d' });
  put(geo('pondW', () => { const s = new T.Shape(); s.moveTo(QX - QW, 0.03); s.bezierCurveTo(QX - QW + 0.08, -0.62, QX + QW - 0.08, -0.62, QX + QW, 0.03); return new T.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false, curveSegments: 24 }); }), '#9be9ee', 0, 0, z1 + 0.105, { k: 'e', c2: '#36a6c4' });
  put(bx(QW * 2, 0.02, 0.012), '#f0feff', QX, 0.0, z1 + 0.141, { k: 'e' });
  put(halfDisc(28), '#7fdcec', QX, 0.045, ZC, { s: [QW, 0.05, 0.62], k: 'g' }); // 水面（擺到地磚上也看得到）
  put(rb(QW * 2 + 0.3, 0.09, 0.16, 0.04), '#d9d3c8', QX, 0.05, z1 + 0.07, { c2: '#b7afa2' });
  for (let k = 0; k <= 12; k++) { const a = HP + k * Math.PI / 12; rock(QX + Math.sin(a) * (QW + 0.07), ZC + Math.cos(a) * 0.7, 0.11 + (k % 3) * 0.035, k); }
  // 錦鯉
  const koi = (x, y, dir, c) => xf([x, y, z1 + 0.16], [0, 0, dir > 0 ? 0.1 : -0.12], () => {
    put(sp(1, 14, 10), c, 0, 0, 0, { s: [0.13, 0.055, 0.03], k: 'g' }); put(sp(1, 10, 8), W, dir * 0.03, 0.012, 0.012, { s: [0.06, 0.04, 0.024], k: 'g' });
    put(co(0.05, 0.1, 8), c, -dir * 0.16, 0, 0, { r: [0, 0, -dir * HP], s: [1, 1, 0.3], k: 'g' }); put(sp(1, 6, 4), '#3a3848', dir * 0.09, 0.014, 0.027, { s: 0.008 });
    put(co(0.022, 0.05, 6), c, dir * 0.0, 0.055, 0, { s: [1, 1, 0.3], k: 'g' });
  });
  koi(QX - 0.4, -0.2, 1, '#ff9a4d'); koi(QX + 0.36, -0.34, -1, '#ff7b6b'); koi(QX + 0.62, -0.13, 1, '#fff3df');
  for (const [x, hgt] of [[QX - 0.75, 0.2], [QX - 0.66, 0.28], [QX + 0.05, 0.22], [QX + 0.8, 0.18]]) { const y0 = -0.46 + Math.abs(x - QX) * 0.2; put(tube('weed' + hgt, [[0, 0, 0], [0.025, hgt * 0.35, 0], [-0.02, hgt * 0.7, 0], [0.02, hgt, 0]], 0.013, 0.006, 10, 5), '#4fa862', x, y0, z1 + 0.15); }
  for (let k = 0; k < 7; k++) put(sp(1, 8, 6), k % 2 ? '#bdb5a8' : '#d9d3c8', QX - 0.55 + k * 0.19, -0.47 + Math.abs(k - 3) * 0.035, z1 + 0.15, { s: [0.045, 0.03, 0.02] });
  [[QX - 0.1, -0.3, 0.016], [QX - 0.08, -0.2, 0.012], [QX + 0.5, -0.4, 0.014]].forEach(([x, y, r]) => put(sp(1, 8, 6), '#ecfcff', x, y, z1 + 0.145, { s: r, k: 'e' }));
  // 蓮葉、蓮花
  [[QX - 0.45, 1.95, 0.13], [QX + 0.1, 2.08, 0.15], [QX + 0.55, 1.9, 0.12], [QX - 0.05, 1.86, 0.09], [QX + 0.75, 2.12, 0.1]].forEach(([x, z, r], i) => {
    put(cy(1, 1, 1, 12), i % 2 ? '#74c365' : '#62b55c', x, 0.075, z, { s: [r, 0.012, r * 0.9] });
    if (i < 2) at(x, z, 0, () => { for (let k = 0; k < 7; k++) { const a = k * TAU / 7; put(sp(1, 8, 6), k % 2 ? '#ffc6d9' : '#ff9db8', Math.sin(a) * 0.035, 0.09, Math.cos(a) * 0.035, { s: [0.022, 0.045, 0.022], r: [Math.cos(a) * 0.5, 0, -Math.sin(a) * 0.5] }); } put(sp(0.02, 8, 6), YEL, 0, 0.09, 0); }, 0.025);
  });
  // 蘆葦
  const reeds = (x, z, n) => { for (let k = 0; k < n; k++) { const h = 0.62 + R() * 0.4, dx = (k - n / 2) * 0.07, lean = (R() - 0.5) * 0.14; rod('#6aa85a', [x + dx, 0, z], [x + dx + lean, h, z], 0.009, { n: 5 }); put(ca(0.026, 0.11, 8), '#8a5d3c', x + dx + lean * 1.12, h + 0.08, z, { r: [0, 0, -lean * 1.2] }); xf([x + dx, 0.02, z], [0, k * 1.3, 0], () => xf([0, 0, 0], [-1.3, 0, 0], () => put(leaf(0.55, 0.03, 0.15, 6), '#7cc46f', 0, 0, 0, { c2: G3, s: 0.85 + R() * 0.4 }))); } };
  reeds(QX - QW + 0.08, 2.0, 5); reeds(QX + QW - 0.02, 2.05, 4);
}
// 釣魚：小木樁、釣竿架、釣竿、浮標、水桶（原本浮標剛好落在小池塘裡）
function mkFishing({ put, at, rod }) {
  put(cy(0.17, 0.19, 0.24, 12), '#b88a5e', 16.3, 0.12, 1.52, { c2: '#96704c' }); put(cy(0.165, 0.165, 0.01, 12), '#e6c79f', 16.3, 0.243, 1.52); put(tor(0.09, 0.008, 4, 14), '#c9a57c', 16.3, 0.246, 1.52, { r: [HP, 0, 0] });
  rod('#96704c', [16.62, 0, 1.75], [16.62, 0.34, 1.75], 0.015); rod('#96704c', [16.62, 0.3, 1.75], [16.66, 0.42, 1.78], 0.012); rod('#96704c', [16.62, 0.3, 1.75], [16.58, 0.42, 1.72], 0.012);
  rod('#7a5a44', [16.42, 0.2, 1.62], [17.3, 1.0, 2.02], 0.011, { n: 6 }); rod('#fffaf3', [17.3, 1.0, 2.02], [17.34, 0.1, 2.06], 0.003, { n: 4 });
  put(sp(0.035, 10, 8), CORAL, 17.34, 0.075, 2.06, { k: 'g' }); put(sp(0.03, 10, 8), W, 17.34, 0.1, 2.06, { k: 'g' });
  at(15.95, 1.72, 0, () => { put(lathe('bucket', [[0.085, 0], [0.11, 0.18], [0.12, 0.18], [0.12, 0.2], [0.1, 0.2], [0.08, 0.02]], 14), SKY, 0, 0, 0, { c2: '#5fb2e3' }); put(tor(0.11, 0.006, 4, 14, Math.PI), '#d8dde4', 0, 0.19, 0, { k: 'c' }); put(co(0.03, 0.06, 6), '#ff9a4d', 0.02, 0.21, 0, { s: [1, 1, 0.3], r: [0, 0, 0.3] }); });
}
// 野餐墊：格子布、野餐籃、吃的
function mkPicnic({ put, xf, drink }, c) {
  const nx = 14, nz = 6, s = 0.115, mid = same(c, '#f0606a') ? '#f9a3ab' : F.tint(c, 0.45);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) put(bx(s, 0.018, s), i % 2 && j % 2 ? c : (i % 2 || j % 2) ? mid : '#fff5f0', (i - (nx - 1) / 2) * s, 0.012, (j - (nz - 1) / 2) * s);
  xf([0, 0.02, -0.12], [0, 0.2, 0], () => { // 野餐籃
    put(lathe('basket', [[0.15, 0], [0.19, 0.2], [0.2, 0.2], [0.2, 0.23], [0.17, 0.23], [0.14, 0.03]], 16), '#dba763', 0, 0, 0, { c2: '#bd8748', s: [1.25, 1, 1] });
    for (const y of [0.07, 0.14]) put(tor(0.172 + y * 0.2, 0.01, 4, 16), '#bd8748', 0, y, 0, { r: [HP, 0, 0], s: [1.25, 1.25, 1] });
    put(tor(0.2, 0.014, 6, 16, Math.PI), '#bd8748', 0, 0.22, 0, { s: [1.2, 1.1, 1] });
    put(blob(1, 2), '#fff5f0', -0.05, 0.22, 0, { s: [0.17, 0.05, 0.12] }); put(ca(0.035, 0.3, 8), '#e8b56a', 0.1, 0.27, 0.02, { r: [0, 0, 1.1] });
    put(cy(0.035, 0.035, 0.2, 8), '#8fd47a', -0.12, 0.3, -0.03, { k: 'g' }); put(cy(0.014, 0.02, 0.07, 6), '#8fd47a', -0.12, 0.43, -0.03, { k: 'g' });
  });
  put(cy(0.1, 0.08, 0.014, 14), W, -0.06, 0.03, 0.2); put(cy(0.07, 0.07, 0.03, 3), '#f6dfa8', -0.06, 0.055, 0.2, { r: [0, 0.4, 0] }); put(cy(0.066, 0.066, 0.008, 3), '#8fd47a', -0.06, 0.055, 0.2, { r: [0, 0.4, 0] });
  put(sp(0.05, 10, 8), '#ff5d6c', 0.2, 0.07, 0.22, { k: 'g' }); put(sp(0.048, 10, 8), '#ffd166', 0.3, 0.07, 0.16, { k: 'g' });
  xf([-0.3, 0.03, 0.16], [0, 0.5, 0], () => { put(geo('melon', () => new T.CylinderGeometry(0.13, 0.13, 0.04, 14, 1, false, -HP, Math.PI)), '#ff7b8a', 0, 0.02, 0, { r: [HP, HP, 0] }); put(geo('melonR', () => new T.TorusGeometry(0.13, 0.014, 5, 12, Math.PI)), '#6cc070', 0, 0.02, 0, { r: [0, 0, Math.PI] }); });
  drink(0.42, 0.02, -0.05, '#ffb347');
}
// 腳踏車（稍微往後靠，原本靠在柵欄邊）
function mkBike({ put, xf, rod }, C) {
  xf([0, 0, 0], [-0.1, 0.12, 0], () => {
    const hub = [[-0.42, 0.3], [0.44, 0.3]];
    hub.forEach(([x, y]) => { put(tor(0.27, 0.024, 8, 28), DARK, x, y, 0); put(tor(0.24, 0.01, 4, 24), '#d8dde4', x, y, 0, { k: 'c' }); put(cy(0.03, 0.03, 0.06, 8), '#d8dde4', x, y, 0, { r: [HP, 0, 0], k: 'c' }); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 4; rod('#d8dde4', [x - Math.cos(a) * 0.24, y - Math.sin(a) * 0.24, 0], [x + Math.cos(a) * 0.24, y + Math.sin(a) * 0.24, 0], 0.004, { n: 4, k: 'c' }); } });
    const BB = [-0.05, 0.28, 0], S = [-0.15, 0.72, 0], H = [0.3, 0.72, 0];
    rod(C, BB, S, 0.02); rod(C, S, H, 0.02); rod(C, BB, H, 0.022); rod(C, [-0.42, 0.3, 0], BB, 0.016); rod(C, [-0.42, 0.3, 0], S, 0.014); rod(C, H, [0.44, 0.3, 0], 0.018); rod(C, H, [0.27, 0.9, 0], 0.016);
    rod(DARK, [0.27, 0.9, -0.2], [0.27, 0.9, 0.2], 0.014); put(rb(0.24, 0.05, 0.12, 0.025), '#8a5d3c', -0.18, 0.78, 0); rod(C, S, [-0.17, 0.77, 0], 0.014);
    put(cy(0.07, 0.07, 0.014, 12), '#d8dde4', -0.05, 0.28, 0.03, { r: [HP, 0, 0], k: 'c' }); rod(DARK, [-0.05, 0.28, 0.04], [0.04, 0.16, 0.06], 0.008); put(bx(0.08, 0.02, 0.05), DARK, 0.05, 0.15, 0.08);
    put(rb(0.26, 0.18, 0.22, 0.03), '#dba763', 0.5, 0.82, 0, { c2: '#bd8748' }); put(blob(0, 2), G2, 0.5, 0.93, 0, { s: [0.12, 0.07, 0.1], c2: G4 }); for (let k = 0; k < 5; k++) put(sp(1, 6, 4), [PINK, YEL, W][k % 3], 0.42 + k * 0.04, 0.97 + (k % 2) * 0.03, 0.05 - (k % 3) * 0.04, { s: 0.032 });
  });
}

/* ---------- 目錄：每一種東西的資料＋做法 ---------- */
// 亂數的起點：有列出來的是「改成一件一件之前」那個場景裡同一個東西用到的亂數位置，所以預設的樣子跟以前一樣；沒列的用 id 算。
// 不管哪一種，同一種東西每次重做都長得一樣。
const SEED = {
  'out-pool': 2000660515, 'out-shower': -782446953, 'out-palm': -910329347, 'out-palm-tall': -1733988608, 'out-palm-lean': 1737319427,
  'out-pot': 913660166, 'out-pot-s': 217883299, 'out-fountain': -1500952720, 'out-cherry': -996999444, 'out-cherry-s': 826990069,
  'out-pond': -1643987714, 'out-stump': 563648981, 'out-mushroom': 1763379124, 'out-bush-flower': -1331858029, 'out-bush': -387892674,
  'out-flowers': -1858540205, 'out-flowers-wild': 1981262412, 'out-flowers-s': 333943890, 'out-flowers-fly': 525767481, 'out-daisy': 1518521433,
  'out-grass': 1235782242, 'out-grass-s': -1629749820,
};
const PATH_SEED = 153942102; // 公園步道的石板（同上）
const hash = s => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h | 0; };
const PARTS = new Map(), OFF = {}; // 做好的零件（依 id＋顏色快取）；每種東西的原點在「做法座標」裡的位置
const HEX = /^#[0-9a-f]{6}$/i;
// o：c 預設顏色、tint:false 不能換色、plant 植物、o [x, z] 原點在做法座標的哪裡、spots 成員用這個東西的位置（做法座標）、edge 只能貼著地面前緣、lay 平貼地面的薄東西是照哪個地面高度做的
function item(id, name, price, o, make) {
  const [ox, oz] = OFF[id] = o.o || [0, 0];
  const d = { id, name, c: o.c, tags: o.plant ? ['out', 'plant'] : ['out'], out: true, price };
  if (o.tint === false) d.tint = false;
  if (o.edge) d.edge = o.edge;
  if (o.lay != null) d.lay = o.lay;
  if (o.spots) d.spots = o.spots.map(([x, z, face, act, text, y, kind]) => ({ x: x - ox, z: z - oz, face, act, text, y, kind }));
  d.parts = (c, env) => { // env 目前用不到（可以傳 {}）；顏色要是 #rrggbb，不是的話用預設顏色
    const col = d.tint !== false && HEX.test(c || '') ? c.toLowerCase() : d.c, key = id + '|' + col;
    let ps = PARTS.get(key);
    if (!ps) {
      const B = batcher(), R = rng(SEED[id] ?? hash(id));
      B.at(-ox, -oz, 0, () => make({ ...B, R, ...kit(B, R) }, col));
      PARTS.set(key, ps = B.done().map(({ k, g }) => ({ k, g, m: mat(k) })));
    }
    return ps.map(p => ({ g: p.g, m: p.m, p: [0, 0, 0], r: [0, 0, 0], s: [1, 1, 1], k: p.k }));
  };
  return d;
}
const PL = { tint: false, plant: true };
export const ITEMS = [
  /* ----- 泳池邊 ----- */
  item('out-pool', '泳池', 600, { c: '#72d6f5', tint: false, edge: 'front', o: [PXM, ZF], spots: [[5.13, 1.38, HP, 'lie', '漂在水上', 0.08, 'float'], [6.95, 1.55, 0, 'sit', '泡在游泳圈', -0.32, 'ring'], [3.45, 1.7, 0.25, 'swim', '游泳', -0.38, 'swim'], [6.05, 1.9, -0.25, 'swim', '游泳', -0.38, 'swim'], [2.55, 1.72, 0.35, 'sit', '坐階梯泡水', -0.2, 'steps']] }, mkPool),
  item('out-diving', '跳水板', 180, { c: AQUA, o: [-0.59, 0], spots: [[-1.4, 0, -1.05, 'yoga', '準備跳水', 0.6, 'dive']] }, mkDiving),
  item('out-slide', '滑水道', 500, { c: YEL, o: [1.9, 0.03] }, mkSlide),
  item('out-shower', '沖澡柱', 120, { c: '#cfeaf3', tint: false }, mkShower),
  item('out-lounger', '躺椅', 90, { c: PINK, spots: [[0, 0.18, 0, 'lie', '曬太陽', 0.28, 'lounger']] }, mkLounger),
  item('out-parasol', '陽傘', 110, { c: CORAL }, mkParasol),
  item('out-side-table', '飲料小桌', 60, { c: W, tint: false }, mkSideTable(0)),
  item('out-side-table-book', '看書小桌', 60, { c: W, tint: false }, mkSideTable(1)),
  item('out-flipflops', '拖鞋', 30, { c: CORAL, o: [0.065, 0.015], lay: 0.06 }, mkFlipflops),
  item('out-beach-ball', '海灘球', 40, { c: PINK }, ({ put }, c) => put(sp(0.16, 24, 14), W, 0, 0.22, 0, { k: 'g', st: [6, c, W, AQUA, W, YEL], r: [0.3, 0.2, 0.5] })),
  item('out-cooler', '保冷箱', 60, { c: SKY }, ({ put, rod }, c) => { put(rb(0.4, 0.26, 0.28, 0.04), c, 0, 0.19, 0, { c2: dk(c, SKY, '#5fb2e3') }); put(rb(0.42, 0.07, 0.3, 0.03), W, 0, 0.345, 0); rod(W, [-0.14, 0.38, 0], [0.14, 0.38, 0], 0.014); }),
  item('out-clothesline', '曬衣繩', 80, { c: CORAL, tint: false, o: [7.29, ZB + 0.36] }, mkClothesline),
  item('out-lifeguard', '救生員椅', 220, { c: CORAL, spots: [[0, 0.04, 0, 'sit', '當救生員', 1.46, 'lifeguard']] }, mkLifeguard),
  item('out-palm', '椰子樹', 200, { c: '#6cc070', ...PL }, mkPalm(2.75, 0.5)),
  item('out-palm-tall', '高椰子樹', 240, { c: '#6cc070', ...PL }, mkPalm(3.3, -0.2)),
  item('out-palm-lean', '斜椰子樹', 200, { c: '#6cc070', ...PL }, mkPalm(2.6, -0.55)),
  item('out-pot', '大盆栽', 70, { c: '#f0a37f', plant: true }, ({ pot }, c) => pot(0, 0, 1.15, 8, c, dk(c, '#f0a37f', '#d98a68', 0.88))),
  item('out-pot-s', '小盆栽', 50, { c: '#f0a37f', plant: true }, ({ pot }, c) => pot(0, 0, 0.9, 6, c, dk(c, '#f0a37f', '#d98a68', 0.88))),
  item('out-deck-mat', '伸展墊', 40, { c: LAV, o: [0.12, 0], lay: 0.06, spots: [[0, 0, 0, 'yoga', '池邊伸展', 0.03, 'yoga']] }, ({ put }, c) => { put(rb(0.62, 0.025, 1.0, 0.012), c, 0, 0.07, 0); put(bx(0.62, 0.027, 0.05), W, 0, 0.07, 0.36); put(ca(0.05, 0.56, 8), MINT, 0.5, 0.11, -0.2, { r: [HP, 0, 0.1] }); }),
  /* ----- 公園 ----- */
  item('out-kiosk', '冰淇淋果汁亭', 600, { c: MINT, o: [0, 0.15], spots: [[-0.45, 0.7, 0.2, 'coffee', '喝果汁', 0, 'kiosk'], [0.55, 0.62, -0.2, 'coffee', '吃冰淇淋', 0, 'kiosk']] }, mkKiosk),
  item('out-menu-board', '冰淇淋立牌', 50, { c: DARK, tint: false }, mkMenuBoard),
  item('out-signpost', '指路牌', 80, { c: WOOD, tint: false }, mkSignpost),
  item('out-bench', '公園長椅', 120, { c: '#e0a872', spots: [[-0.5, 0.06, 0, 'bench', '坐公園', 0.36, 'bench'], [0.5, 0.06, 0, 'bench', '坐公園', 0.36, 'bench']] }, mkBench),
  item('out-fountain', '噴水池', 550, { c: STONE, tint: false, spots: [[-0.6, 0.66, -0.6, 'sit', '坐噴水池邊', 0.3, 'fountain'], [0.6, 0.66, 0.6, 'sit', '坐噴水池邊', 0.3, 'fountain']] }, mkFountain),
  item('out-lamp', '路燈', 100, { c: '#3f5560' }, mkLamp(false)),
  item('out-lamp-bird', '小鳥路燈', 110, { c: '#3f5560' }, mkLamp(true)),
  item('out-tree-fruit', '果樹', 260, { c: G2, ...PL }, ({ roundTree }) => roundTree('a', 3.1, 1.15, [G1, G2, G3, G4], '#ff7b6b')),
  item('out-tree', '大樹', 280, { c: '#80c96b', ...PL }, ({ roundTree }) => roundTree('c', 3.4, 1.3, ['#a6df80', '#80c96b', '#5fae5a', '#418f55'])),
  item('out-cherry', '櫻花樹', 240, { c: '#ffc6d9', ...PL }, ({ cherry }) => cherry('b', 2.6, 1.0)),
  item('out-cherry-s', '小櫻花樹', 200, { c: '#ffc6d9', ...PL }, ({ cherry }) => cherry('d', 2.4, 0.9)),
  item('out-pine', '松樹', 180, { c: '#55a982', ...PL }, ({ pine }) => pine(3.0, 1.1)),
  item('out-pine-s', '小松樹', 140, { c: '#55a982', ...PL }, ({ pine }) => pine(2.1, 0.85)),
  item('out-pond', '錦鯉池', 450, { c: '#7fdcec', tint: false, edge: 'front', o: [QX, ZF] }, mkPond),
  item('out-fishing', '釣魚組', 130, { c: '#b88a5e', tint: false, o: [16.6, 1.72], spots: [[16.3, 1.52, 0.55, 'sit', '釣魚', 0.16, 'fishing']] }, mkFishing),
  item('out-picnic', '野餐墊', 150, { c: '#f0606a', lay: 0, spots: [[-0.53, -0.11, 0.5, 'sit', '野餐', 0.02, 'picnic'], [0.53, -0.11, -0.5, 'sit', '野餐', 0.02, 'picnic']] }, mkPicnic),
  item('out-yoga-mat', '瑜珈墊', 40, { c: MINT, o: [-0.09, 0], lay: 0, spots: [[0, 0, 0, 'yoga', '做瑜珈', 0.02, 'yoga']] }, ({ put }, c) => { put(rb(0.62, 0.025, 1.0, 0.012), c, 0, 0.022, 0); put(bx(0.62, 0.027, 0.05), W, 0, 0.022, 0.36); put(cy(0.04, 0.035, 0.16, 8), SKY, -0.45, 0.08, 0.3, { k: 'g' }); put(cy(0.025, 0.025, 0.03, 8), W, -0.45, 0.175, 0.3); }),
  item('out-bike', '腳踏車', 200, { c: CORAL }, mkBike),
  item('out-stump', '樹樁香菇', 70, { c: '#b88a5e', ...PL, o: [0.07, 0] }, ({ put, shroom }) => {
    put(cy(0.2, 0.24, 0.2, 12), '#b88a5e', 0, 0.1, 0, { c2: '#96704c' }); put(cy(0.195, 0.195, 0.01, 12), '#e6c79f', 0, 0.203, 0); put(tor(0.11, 0.008, 4, 14), '#c9a57c', 0, 0.206, 0, { r: [HP, 0, 0] });
    shroom(0.3, 0.07, 1.1); shroom(-0.25, 0.12, 0.8, '#ffb347'); shroom(0.4, -0.08, 0.65);
  }),
  item('out-mushroom', '香菇', 30, { c: CORAL, plant: true, o: [0.12, 0.07] }, ({ shroom }, c) => { shroom(0, 0, 1.0, c); shroom(0.25, 0.15, 0.7, '#ffb347'); }),
  item('out-rocks', '石頭堆', 40, { c: '#d9d3c8', tint: false, o: [0.12, 0.03] }, ({ rock }) => { rock(0, 0, 0.19, 1); rock(0.25, 0.07, 0.11, 2); }),
  item('out-rock', '石頭', 30, { c: '#d9d3c8', tint: false }, ({ rock }) => rock(0, 0, 0.15, 0)),
  item('out-bush', '灌木', 50, { c: '#86cf72', ...PL }, ({ bush }) => bush(0, 0, 0.72, null, '#86cf72')),
  item('out-bush-flower', '開花灌木', 60, { c: PINK, plant: true }, ({ bush }, c) => bush(0, 0, 0.92, c)),
  item('out-flowers', '花叢', 40, { c: PINK, ...PL }, ({ flowers }) => flowers(0, 0, 5, 0.35, 0.08)),
  item('out-flowers-wild', '野花叢', 40, { c: YEL, ...PL }, ({ flowers }) => flowers(0, 0, 5, 0.4, 0.15)),
  item('out-flowers-s', '小花叢', 30, { c: LAV, ...PL }, ({ flowers }) => flowers(0, 0, 4, 0.3, 0.1)),
  item('out-flowers-fly', '蝴蝶花叢', 50, { c: LAV, plant: true }, ({ flowers, butterfly }, c) => { flowers(0, 0, 4, 0.35, 0.12); butterfly(-0.2, 0.75, 0.05, c); }),
  item('out-daisy', '小雛菊', 30, { c: PINK, plant: true }, ({ flower }, c) => { flower(0, 0, 0, c); flower(-0.09, 0.03, 0, c, 0.17); flower(0.08, -0.03, 0, F.tint(c, 0.3), 0.21); }),
  item('out-grass', '草叢', 30, { c: G2, ...PL }, ({ tuft }) => tuft(0, 0, 1.18)),
  item('out-grass-s', '小草', 30, { c: G2, ...PL }, ({ tuft }) => tuft(0, 0, 0.87)),
];
const BY = Object.fromEntries(ITEMS.map(d => [d.id, d]));

/* ================= 地塊：戶外分成幾塊，每塊像一個房間；items 是預設的擺法（就是原本那個場景） ================= */
// 草叢原本的位置：[x, z, 轉幾度（弧度）, 1 大／0 小]
const TUFTS = [
  [10.88, 0.59, 1.03, 0], [11.24, 1.63, 1.2, 1], [11.86, 0.65, 6.07, 0], [12.46, 1.62, 0.55, 1], [13.1, 0.64, 3.35, 1], [13.62, 1.67, 4.41, 1],
  [14.08, 0.6, 1.29, 0], [14.46, 1.6, 1.06, 1], [15.29, 0.52, 1.88, 1], [15.57, 1.57, 6.04, 1], [16.19, 0.45, 4.96, 0], [16.68, 1.52, 0.77, 0],
  [17.37, 0.59, 1.91, 1], [17.8, 1.61, 2.28, 1], [18.3, 0.63, 0.2, 1], [19.1, 1.71, 0.75, 1], [19.48, 0.67, 1.02, 1], [20.13, 1.67, 0.39, 0],
  [20.66, 0.54, 5.34, 1], [21.33, 1.59, 0.39, 0], [21.63, 0.47, 5.71, 0], [11.72, 0.82, 0.65, 1], [12.44, 0.02, 1.06, 1], [10.87, -0.78, 1.55, 1],
  [20.91, 0.69, 2.04, 1], [10.76, 0.76, 1.43, 0], [17.45, 0.36, 4.59, 0], [13.21, 0.25, 2.93, 0], [12.9, -0.23, 0.17, 0], [15.81, 0.62, 5.59, 1],
  [16.45, 0.04, 5.45, 1], [16.98, 0.33, 1.33, 1], [12.7, -0.09, 4.5, 1], [10.87, 0.82, 4.11, 1], [16.87, -0.4, 1.56, 0], [18.77, -0.58, 3.82, 0],
  [18.12, 0.83, 0.29, 0], [20.74, 0.61, 1.52, 0], [11.15, -0.62, 0.47, 0], [20.65, 0.19, 3.85, 0], [11.35, 0.46, 5.2, 0], [18.32, 0.55, 4.21, 0],
  [13.85, 0.24, 0.44, 1], [13.07, -0.12, 2.93, 0], [19.72, 0.23, 1.89, 0], [14.78, -0.82, 5.15, 0], [15.96, -0.82, 3.35, 0], [12.25, 2.09, 1.38, 1],
  [11.1, 2.01, 5.41, 1], [19.99, 2.08, 4.97, 0], [11.68, 1.87, 1.17, 1], [20.4, 1.96, 3.47, 1], [15.9, 2.11, 5.45, 1], [14.84, 1.93, 2.42, 0],
  [20.38, 2.08, 4.41, 1], [16.07, 1.95, 2.55, 1], [19.97, 2.04, 5.6, 1], [16.83, 1.94, 2.48, 1], [20.51, 2.04, 3.83, 1], [0.15, 0.9, 2.44, 1],
  [0.2, -0.9, 1.51, 1], [0.12, 1.9, 3.46, 1],
];
const MIDX = 10.3; // 泳池區和公園的分界
const pz = x => 1.08 + 0.07 * Math.sin((x - 10.3) * 0.9); // 公園步道的中線
const stroll = () => [11.2, 13.2, 15.2, 17.4, 19.6].map((x, i) => ({ x, z: pz(x) + (i % 2 ? 0.06 : -0.06), face: 0, act: 'stroll', text: '散步' }));
const r4 = v => Math.round(v * 1e4) / 1e4;
export function plots(z0, z1) {
  const HZ = z0 + 0.3, pool = [], park = [];
  // 位置用「做法座標的原點放在哪」來寫（跟原本場景的寫法一樣），這裡換成東西自己原點的位置
  const P = (kind, ax, az, ry = 0, c) => {
    const [ox, oz] = OFF[kind], cs = Math.cos(ry), sn = Math.sin(ry);
    const it = { kind, x: r4(ax + ox * cs + oz * sn), z: BY[kind].edge ? z1 : r4(az - ox * sn + oz * cs), ry };
    if (c) it.c = c;
    (it.x < MIDX ? pool : park).push(it);
  };
  /* ----- 泳池區 ----- */
  P('out-diving', 9.15, 1.8);
  P('out-pool', 0, 0);
  P('out-slide', 0, 0);
  P('out-shower', 2.4, -1.5);
  for (const [x, ry, c] of [[3.85, 0.35, PINK], [5.55, -0.35, SKY], [6.7, 0.35, YEL], [8.35, -0.35, MINT]]) P('out-lounger', x, -0.9, ry, c);
  P('out-parasol', 4.7, -1.3, 0, CORAL); P('out-parasol', 7.52, -1.3, 0.2, SKY);
  P('out-side-table', 4.7, -0.7); P('out-side-table-book', 7.52, -0.7);
  for (const [x, z, c] of [[3.55, -0.3, CORAL], [6.1, -0.35, AQUA], [8.75, -0.35, LAV]]) P('out-flipflops', x, z, 0, c);
  P('out-beach-ball', 5.15, -0.2);
  P('out-cooler', 8.9, -0.2, 0.2);
  P('out-clothesline', 0, z0 - ZB);
  P('out-lifeguard', 9.6, -1.3);
  P('out-palm', 3.4, HZ + 0.05); P('out-palm-tall', 6.15, HZ); P('out-palm-lean', 8.9, HZ + 0.05);
  P('out-pot', 9.8, 2.0); P('out-pot-s', 0.72, -0.2);
  P('out-deck-mat', 1.0, 1.72);
  /* ----- 公園 ----- */
  P('out-kiosk', 11.4, -1.3); P('out-menu-board', 12.45, -1.4, -0.25);
  P('out-signpost', 10.32, 0.7);
  P('out-bench', 13.65, -0.8, 0, '#e0a872'); P('out-bench', 18.65, 0.15, 0, '#e8b98a');
  P('out-fountain', 15.6, -0.85);
  P('out-lamp', 12.5, 0.62); P('out-lamp-bird', 17.5, 0.62, Math.PI); P('out-lamp', 21.72, -0.55);
  P('out-tree-fruit', 12.8, -1.95); P('out-cherry', 14.35, -1.9); P('out-pine', 17.2, -1.9); P('out-pine-s', 17.95, -1.6); P('out-tree', 19.45, -1.9, 0.8); P('out-cherry-s', 21.35, -1.7);
  P('out-pond', 0, 0); P('out-fishing', 0, 0);
  P('out-picnic', 20.25, 1.85);
  P('out-yoga-mat', 21.5, 0.35, 0.15);
  P('out-bike', 20.3, -1.4);
  P('out-stump', 14.55, 1.98);
  P('out-mushroom', 17.45, -1.35); P('out-mushroom', 12.95, -1.6, 1.2);
  P('out-rocks', 13.15, 2.05); P('out-rocks', 19.9, -0.9, -0.25); P('out-rock', 11.6, 0.35); P('out-rock', 21.75, 2.05); P('out-rock', 16.55, -1.5, 2.6);
  P('out-bush-flower', 10.95, 1.98, 0, PINK); P('out-bush', 12.1, 2.08); P('out-bush-flower', 15.75, 2.05, 0.61, W); P('out-bush-flower', 13.6, -1.55, -1.53, YEL);
  P('out-bush', 16.4, -1.62, -0.51); P('out-bush-flower', 18.75, -1.5, 1.78, PINK); P('out-bush-flower', 21.2, -0.9, 2.1, W); P('out-bush', 19.2, 2.12, -0.26);
  P('out-flowers-fly', 11.6, 2.02, 0, YEL); P('out-flowers', 12.7, 2.1); P('out-flowers', 13.9, 2.0, 0.35); P('out-flowers', 15.2, 2.1, -0.3); P('out-flowers-s', 16.2, 2.12, 0.25); P('out-flowers-s', 21.6, 1.2, -0.4);
  P('out-flowers-wild', 12.3, 0.2); P('out-flowers-fly', 14.2, 0.35, 0, LAV); P('out-flowers-s', 17.0, 0.3); P('out-flowers-fly', 19.8, 0.35, 0, W); P('out-flowers-wild', 14.7, -1.45, 0.3); P('out-flowers-s', 20.0, -0.5, 0.3); P('out-flowers-fly', 18.6, -0.75, -0.3, '#ffb3cf');
  [[10.8, 1.6], [12.45, 0.65], [14.1, 1.57], [15.75, 0.51], [17.4, 1.57], [19.05, 0.65], [20.7, 1.6]].forEach(([x, z], i) => P('out-daisy', x, z, 0, i % 2 ? CORAL : PINK));
  for (const [x, z, a, big] of TUFTS) P(big ? 'out-grass' : 'out-grass-s', x, z, r4(a - (big ? 1.51 : 1.56)));
  return [
    { id: 'pool', name: '泳池區', x0: 0, x1: MIDX, items: pool, walk: [] },
    { id: 'park', name: '公園', x0: MIDX, x1: OW, items: park, walk: stroll() },
  ];
}

/* ================= 底：地面（池畔地磚、公園步道、踏石）、後面的樹籬和白色柵欄——這些不能搬 ================= */
function baseScene(z0, z1) {
  const B = batcher(), { put } = B, R = rng(11);
  const { bird } = kit(B, R);
  /* 後面：一整排樹籬＋白色柵欄，把場景框起來 */
  const HZ = z0 + 0.3, FZ = z0 + 0.62;
  for (let x = 0.45, i = 0; x < OW - 0.3; x += 0.47, i++) {
    const r = 0.36 + R() * 0.1, h = 0.4 + R() * 0.12 + (i % 5 === 0 ? 0.08 : 0);
    put(blob(i % 3, 3), i % 4 === 1 ? '#6bb862' : '#5fae5a', x, h * 0.9, HZ + (R() - 0.5) * 0.08, { s: [r, h, 0.32], r: [0, i * 0.9, 0], c2: '#3f8a4c' });
    if (i % 3 === 0) put(blob((i + 1) % 3, 2), '#86cf72', x + 0.12, h * 1.62, HZ + 0.1, { s: [0.16, 0.12, 0.14], c2: '#5fae5a' });
    if (i % 2) put(sp(1, 6, 4), x < 10.3 ? '#ff9db8' : W, x + (R() - 0.5) * 0.3, h * (0.9 + R() * 0.7), HZ + 0.3, { s: 0.035 });
  }
  for (let x = 0.3, i = 0; x < OW - 0.15; x += 0.17, i++) {
    if (i % 10 === 0) { put(rb(0.11, 0.74, 0.11, 0.03), W, x, 0.37, FZ, { c2: '#e3dccf' }); put(sp(0.07, 12, 8), W, x, 0.78, FZ); continue; }
    put(bx(0.1, 0.5, 0.035), W, x, 0.3, FZ, { c2: '#e3dccf' }); put(cy(0.05, 0.05, 0.035, 10), W, x, 0.55, FZ, { r: [HP, 0, 0] });
  }
  for (const y of [0.2, 0.44]) put(bx(OW - 0.5, 0.05, 0.03), '#f1ebdf', OW / 2, y, FZ - 0.03);
  bird(14.75, 0.8, FZ, YEL, -HP); bird(8.02, 0.8, FZ, SKY, HP); // 柵欄上的小鳥
  /* 左半：池畔地磚（兩種顏色交錯，鋪滿整片；泳池是擺在上面的東西） */
  const DX0 = 0.35, DX1 = 10.25, DZ0 = z0 + 0.72;
  put(bx(DX1 - DX0, 0.04, z1 - DZ0), '#dccbad', (DX0 + DX1) / 2, 0.02, (DZ0 + z1) / 2);
  {
    const nx = 16, nz = Math.max(4, Math.round((z1 - DZ0) / 0.62)), tw = (DX1 - DX0) / nx, td = (z1 - DZ0) / nz;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) put(bx(tw - 0.035, 0.03, td - 0.035), (i + j) % 2 ? '#f8eedb' : '#eedfc4', DX0 + (i + 0.5) * tw, 0.045, DZ0 + (j + 0.5) * td);
    for (const x of [DX0, DX1]) put(rb(0.12, 0.1, z1 - DZ0 + 0.06, 0.04), STONE, x, 0.05, (DZ0 + z1) / 2 + 0.03, { c2: STONE2 });
    put(rb(DX1 - DX0 + 0.12, 0.38, 0.12, 0.03), '#eadcc2', (DX0 + DX1) / 2, -0.13, z1 + 0.03, { c2: '#d3c2a2' }); // 前緣的地基
  }
  /* 右半：公園步道——沙色底＋一塊一塊的石板，兩邊一排小圓石；通往噴水池的踏石 */
  const RP = rng(PATH_SEED);
  for (let x = 10.45; x < OW - 0.1; x += 0.36) put(rb(0.42, 0.03, 0.68, 0.012), '#ecdcbc', x, 0.016, pz(x));
  for (let x = 10.5, i = 0; x < OW - 0.15; x += 0.3, i++) {
    const r = 0.13 + RP() * 0.05, z = pz(x) + (i % 2 ? 0.16 : -0.16) + (RP() - 0.5) * 0.06;
    put(cy(1, 1, 1, 7), ['#f8f0e1', '#eadcc6', '#ddcfb6'][i % 3], x, 0.04, z, { s: [r, 0.03, r * 0.85], r: [0, RP() * 3, 0] });
    for (const s of [-1, 1]) put(sp(1, 8, 6), i % 2 ? '#d8d2c8' : '#c9c2b6', x + s * 0.06, 0.03, pz(x) + s * 0.37, { s: [0.06, 0.05, 0.055] });
  }
  for (let i = 0; i < 4; i++) put(cy(1, 1, 1, 7), '#eadcc6', 15.6 + (i % 2 ? 0.07 : -0.07), 0.03, 0.62 - i * 0.2, { s: [0.14, 0.03, 0.11], r: [0, i, 0] });
  return { meshes: B.done(), walk: stroll() };
}

/* ---------- 把一批擺好的東西（[{ kind, x, z, ry, c }]）併成幾個大網格；順便算出成員可以去的點 ---------- */
function bakeItems(list) {
  const todo = [], size = {}, spots = [];
  for (const it of list) {
    const d = BY[it.kind]; if (!d) continue;
    const ry = +it.ry || 0, cs = Math.cos(ry), sn = Math.sin(ry);
    for (const p of d.parts(it.c, {})) { todo.push([p, it, cs, sn]); size[p.k] = (size[p.k] || 0) + p.g.attributes.position.count; }
    for (const s of d.spots || []) spots.push({ ...s, x: it.x + s.x * cs + s.z * sn, z: it.z - s.x * sn + s.z * cs, face: s.face + ry });
  }
  const bk = {};
  for (const k in size) bk[k] = { p: new Float32Array(size[k] * 3), n: new Float32Array(size[k] * 3), c: new Float32Array(size[k] * 3), i: 0 };
  for (const [p, it, cs, sn] of todo) {
    const b = bk[p.k], P = p.g.attributes.position.array, N = p.g.attributes.normal.array, n = P.length;
    b.c.set(p.g.attributes.color.array, b.i);
    for (let j = 0, o = b.i; j < n; j += 3, o += 3) {
      b.p[o] = it.x + P[j] * cs + P[j + 2] * sn; b.p[o + 1] = P[j + 1]; b.p[o + 2] = it.z - P[j] * sn + P[j + 2] * cs;
      b.n[o] = N[j] * cs + N[j + 2] * sn; b.n[o + 1] = N[j + 1]; b.n[o + 2] = -N[j] * sn + N[j + 2] * cs;
    }
    b.i += n;
  }
  const meshes = Object.entries(bk).map(([k, b]) => {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(b.p, 3)); g.setAttribute('normal', new T.BufferAttribute(b.n, 3)); g.setAttribute('color', new T.BufferAttribute(b.c, 3));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return { k, g, tris: b.p.length / 9 };
  });
  return { meshes, spots };
}

/* ================= 對外 ================= */
// 先把 three 和家具零件工具交進來（可以叫很多次）；ITEMS 的 parts() 要在這之後才能用
export function init(ctx) { if (ctx?.THREE) T = ctx.THREE; if (ctx?.F) F = ctx.F; }
// 蓋戶外區。ctx.items 有值：只蓋「底」，東西由呼叫的人自己依 plots()／使用者的擺法去擺（spots 也自己算）。
// 沒有：連預設的東西一起蓋好（跟改版前一模一樣的做法：底＋每個地塊預設的東西）。
export function build(ctx) {
  const { X, group, z0, z1 } = ctx, own = !!ctx.items;
  try {
    init(ctx);
    const key = `${z0}|${z1}`;
    if (!BUILT || BUILT.key !== key) BUILT = { key, ...baseScene(z0, z1), stuff: null };
    if (!own && !BUILT.stuff) BUILT.stuff = bakeItems(plots(z0, z1).flatMap(p => p.items));
    const root = new T.Group(); root.name = 'kkOutdoorStuff'; root.position.x = X(0);
    for (const { k, g } of own ? BUILT.meshes : [...BUILT.meshes, ...BUILT.stuff.meshes]) {
      const me = new T.Mesh(g, mat(k));
      me.castShadow = k !== 'w' && k !== 'e'; me.receiveShadow = k !== 'e';
      if (k === 'w') me.renderOrder = 2;
      root.add(me);
    }
    group.add(root);
    return { spots: own ? [] : BUILT.stuff.spots.map(s => ({ ...s, x: X(s.x) })), walk: BUILT.walk.map(s => ({ ...s, x: X(s.x) })) };
  } catch (e) { // 萬一做壞了也不要拖垮整棟大樓：只留幾個站著休息的點
    console.warn('戶外區沒蓋好', e);
    const xs = [3, 5, 7, 9, 11, 13, 15, 17, 19, 20, 4, 8];
    return { spots: own ? [] : xs.map((x, i) => ({ x: X(x), z: i % 2 ? -0.6 : 0.2, face: 0, act: 'coffee', text: '在外面休息', y: 0, kind: 'rest' })), walk: [11, 13, 15, 17, 19].map(x => ({ x: X(x), z: 1.1, face: 0, act: 'stroll', text: '散步' })) };
  }
}

/* ================= 對外：大樓旁邊、屋頂、房間裡的樹和盆栽（取代原本方塊感的那批） ================= */
// items：[{ kind, x, y, z, s, seed }]（世界座標，y 是底部高度）；kind：tree 樹、potted 盆栽、bushLarge／bush 灌木、flower 花、grass 草、rock 石頭
const PALS = [[G1, G2, G3, G4], ['#a6df80', '#80c96b', '#5fae5a', '#418f55'], ['#b4e08a', '#8fcf6f', '#69b35c', '#4a9554']];
const POTC = [['#ece5d8', '#cfc6b6'], ['#d9d4cc', '#b5aea3'], ['#b3aec2', '#8f8aa6'], ['#e3cdb4', '#c4a98a']];
export function vegetation(ctx, items) {
  try {
    T = ctx.THREE; F = ctx.F;
    const B = batcher(); let cur = rng(1);
    const R = () => cur(), K = kit(B, R);
    const grow = (kind, sd, s) => {
      if (kind === 'tree') {
        const q = Math.round(Math.min(1.5, Math.max(0.5, s)) * 20) / 20, v = sd % 6;
        B.xf([0, 0, 0], [0, (R() - 0.5) * 0.9, 0], () => {
          if (v === 2) K.cherry('vc' + q, 2.6 * q, 0.76 * q, false);
          else if (v === 3) K.pine(3.0 * q, q);
          else K.roundTree('v' + q, 2.9 * q, 0.8 * q, PALS[v % 3], v === 4 ? (sd % 2 ? '#ff7b6b' : '#ffb347') : null);
        });
      } else if (kind === 'potted') { const c = POTC[sd % 4]; K.potted((sd >> 2) % 4, Math.min(2, Math.max(0.4, s)), c[0], c[1]); }
      else if (kind === 'bushLarge') K.bush(0, 0, 0.72 * s, sd % 3 === 0 ? K.FC[sd % 5] : null, sd % 2 ? G2 : '#86cf72');
      else if (kind === 'bush') K.bush(0, 0, 0.5 * s, sd % 2 ? K.FC[sd % 5] : null, sd % 3 ? G2 : '#86cf72');
      else if (kind === 'flower') { for (let i = 0; i < 3; i++) K.flower((i - 1) * 0.1 + (R() - 0.5) * 0.05, (R() - 0.5) * 0.1, sd % 3, K.FC[(sd + (i === 1 ? 0 : i + 1)) % K.FC.length]); }
      else if (kind === 'grass') { K.tuft(-0.06, 0, 1.3 * s); K.tuft(0.08, 0.04, 0.95 * s); if (sd % 3 === 0) K.flower(0.02, 0.08, 0, W); }
      else if (kind === 'rock') { K.rock(0, 0, (0.14 + R() * 0.08) * s, sd); if (sd % 2) K.rock(0.2, 0.06, 0.08 * s, sd + 1); }
    };
    for (const it of items || []) {
      if (!it || !Number.isFinite(it.x) || !Number.isFinite(it.z)) continue;
      const sd = Math.abs(Math.round(+it.seed || 0)), s = it.s > 0 ? +it.s : 1;
      cur = rng(sd * 7 + 3);
      B.at(it.x, it.z, 0, () => grow(it.kind, sd, s), +it.y || 0);
    }
    for (const { k, g } of B.done()) { // 這裡的網格每次都是新做的（大樓重蓋時會自己清掉）
      const me = new T.Mesh(g, mat(k));
      me.castShadow = me.receiveShadow = true; me.userData.own = true;
      ctx.group.add(me);
    }
  } catch (e) { console.warn('樹和盆栽沒畫好', e); }
}
