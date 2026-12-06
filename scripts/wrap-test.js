#!/usr/bin/env node
/*
 * Headless verification for the horizontal-wrap options in src/.
 *
 * Usage:  node scripts/wrap-test.js
 *
 * Loads the compiled library from lib/ (run `npm install && make` or `npm run
 * build:lib` first) and exercises:
 *   1. Noise.Simplex({wrapX:true})           - seam continuity and periodicity
 *   2. Map.Cellular({wrapX:true})            - translation invariance, seam
 *                                              neighbor counts, connect tunnels
 *   3. Path.AStar / Path.Dijkstra ({wrapX})  - shortest paths vs brute-force BFS
 *      for topologies 4, 6 and 8
 *   4. Backward compatibility                - opt-in defaults are byte-identical
 *                                              to the pre-change library.
 *
 * Exits non-zero when any check fails.
 */

const path = require("path");

const LIB = path.join(__dirname, "..", "lib", "index.js");

function hash(str) {
	const crypto = require("crypto");
	return crypto.createHash("sha1").update(str).digest("hex").slice(0, 16);
}

let failures = 0;
let checks = 0;

function check(label, condition, detail) {
	checks++;
	if (!condition) {
		failures++;
		console.log("  FAIL  " + label + (detail ? "\n        " + detail : ""));
	} else {
		console.log("  ok    " + label + (detail ? "  (" + detail + ")" : ""));
	}
}

async function loadLib() {
	if (typeof require === "function") {
		try { return require(LIB); } catch (e) { /* fall through to dynamic import */ }
	}
	const mod = await import("file://" + LIB);
	return mod.default || mod;
}

/* 3D embedding reproduces the value at the same seed regardless of how the
 * period is expressed, so equivalent options can be compared cheaply. */

/* ---------------------------------------------------------------------------
 * Reference (pre-change) fingerprints. Captured from the original library
 * before the wrap options were added; the unwrapped path must still match.
 * ------------------------------------------------------------------------- */
const REFERENCE = {
	noiseSeed5: "c2918fc25174316b",
	noiseNeg: "c7e5a826183549d0",
	cell4: "5331906ed6f3db73",
	cell6: "377f04fe9c9e0bc8",
	cell8: "b0a765cd6e9430ee",
	cell8odd: "3bca9bd999dfb528",
	connect8: "eaf870e581fa0ae0",
	connect4: "bcd6306704c0b428",
	connect6: "a0915799db6fc15e",
	astar8: "856d284bba6f4b68",
	astar4: "c5537314f68832cf",
	astar6: "4fc4a7b869e5f9a7",
	dijkstra8: "856d284bba6f4b68",
	dijkstra4: "c5537314f68832cf",
	dijkstra6: "4fc4a7b869e5f9a7",
	dijkstraCache: "528a6c3749931239",
	visits: 400
};

/* ---------------------------------------------------------------------------
 * Noise
 * ------------------------------------------------------------------------- */
const NOISE_W = 128, NOISE_H = 64, NOISE_SCALE = 16;

function noisePeriodError(n, period) {
	let max = 0;
	for (let j = -4; j <= 4; j++) {
		for (let i = -3; i <= 3; i++) {
			let x = i * 7.31 + j;
			max = Math.max(max, Math.abs(n.get(x, j / 13) - n.get(x + period, j / 13)));
		}
	}
	return max;
}

function noiseSeamStats(n) {
	let seam = 0, seamMax = 0;
	for (let j = 0; j < NOISE_H; j++) {
		let d = Math.abs(n.get((NOISE_W - 1) / NOISE_SCALE, j / NOISE_SCALE) -
			n.get(0, j / NOISE_SCALE));
		seam += d;
		seamMax = Math.max(seamMax, d);
	}
	seam /= NOISE_H;

	let normal = 0, normalMax = 0, pairs = 0;
	for (let i = 0; i < NOISE_W; i++) {
		for (let j = 0; j < NOISE_H; j++) {
			/* Ordinary adjacent columns only; the seam pair (W-1 -> 0) is measured separately. */
			if (i === NOISE_W - 1) { continue; }
			let d = Math.abs(n.get(i / NOISE_SCALE, j / NOISE_SCALE) -
				n.get((i + 1) / NOISE_SCALE, j / NOISE_SCALE));
			normal += d;
			normalMax = Math.max(normalMax, d);
			pairs++;
		}
	}
	normal /= pairs;
	return { seam, seamMax, normal, normalMax };
}

function testNoise(ROT) {
	console.log("\nNoise.Simplex horizontal wrapping");

	/* Backward compatible (default) sampling. */
	ROT.RNG.setSeed(5);
	const plain = new ROT.Noise.Simplex();
	let s = "";
	for (let j = 0; j < NOISE_H; j++) {
		for (let i = 0; i < NOISE_W; i++) { s += plain.get(i / NOISE_SCALE, j / NOISE_SCALE).toPrecision(17) + ","; }
	}
	check("default sample unchanged since before the change", hash(s) === REFERENCE.noiseSeed5,
		"sha1 " + hash(s));
	let neg = "";
	for (let j = -7; j <= 7; j++) { for (let i = -9; i <= 9; i++) { neg += plain.get(i / 7.3, j / 5.1).toPrecision(17) + ","; } }
	check("default negative-coordinate samples unchanged", hash(neg) === REFERENCE.noiseNeg,
		"sha1 " + hash(neg));
	/* Baseline seam number, for a like-for-like comparison in the log. */
	const base = noiseSeamStats(plain);
	console.log("        default seam avg/max: " + base.seam.toFixed(3) + " / " + base.seamMax.toFixed(3) +
		", normal adjacent avg/max: " + base.normal.toFixed(3) + " / " + base.normalMax.toFixed(3));
	check("seam before the change (for reference)", Math.abs(base.seam - 0.7455458682691408) < 1e-12,
		"seam " + base.seam.toFixed(6));

	/* Period derived from width and sampling ratio. */
	ROT.RNG.setSeed(5);
	const wrapped = new ROT.Noise.Simplex({ wrapX: true, width: NOISE_W, scale: NOISE_SCALE });
	check("period from width/scale equals 8", wrapped._wrapPeriod === NOISE_W / NOISE_SCALE,
		"period " + wrapped._wrapPeriod);
	check("x and x+period give the same value", noisePeriodError(wrapped, NOISE_W / NOISE_SCALE) < 1e-9,
		"max error " + noisePeriodError(wrapped, NOISE_W / NOISE_SCALE).toExponential(2));

	/* Vertical axis is unchanged for any fixed x: both generators are evaluated at
	 * the same (x, y), and the wrapped result is the 3D scalar field restricted to
	 * the circle, so a row sampled at the same y has the same character. Sample a
	 * fixed x row on both and compare values at the same y offset (they differ by
	 * the usual noise value, so instead assert continuity along y). */
	let rowStepMax = 0;
	for (let j = 0; j < NOISE_H - 1; j++) {
		rowStepMax = Math.max(rowStepMax,
			Math.abs(wrapped.get(0, (j + 1) / NOISE_SCALE) - wrapped.get(0, j / NOISE_SCALE)));
	}
	check("vertical sampling still varies smoothly (no discontinuity introduced)", rowStepMax < 0.5,
		"max row step " + rowStepMax.toFixed(3));

	const wstats = noiseSeamStats(wrapped);
	let seamStep = 0;
	for (let j = 0; j < NOISE_H; j++) {
		seamStep = Math.max(seamStep, Math.abs(wrapped.get((NOISE_W - 1) / NOISE_SCALE, j / NOISE_SCALE) -
			wrapped.get(0, j / NOISE_SCALE)));
	}
	check("seam step stays below the largest ordinary column step", seamStep <= wstats.normalMax,
		seamStep.toFixed(3) + " <= " + wstats.normalMax.toFixed(3));

	console.log("        wrapped  seam avg/max: " + wstats.seam.toFixed(3) + " / " + wstats.seamMax.toFixed(3) +
		", normal adjacent avg/max: " + wstats.normal.toFixed(3) + " / " + wstats.normalMax.toFixed(3));
	check("seam seam difference is comparable to ordinary adjacent columns",
		wstats.seam <= wstats.normalMax && wstats.seamMax <= wstats.normalMax * 1.5,
		"seam avg " + wstats.seam.toFixed(3) + " vs adjacent avg " + wstats.normal.toFixed(3));
	check("seam is far smoother than the unwrapped seam",
		wstats.seam < base.seam * 0.5,
		"wrapped " + wstats.seam.toFixed(3) + " vs default " + base.seam.toFixed(3));
	check("values stay in [-1, 1]", (function () {
		for (let i = 0; i < NOISE_W; i++) {
			for (let j = 0; j < NOISE_H; j++) {
				let v = wrapped.get(i / NOISE_SCALE, j / NOISE_SCALE);
				if (v < -1 || v > 1) { return false; }
			}
		}
		return true;
	})());

	/* Equivalent option spellings all yield the same period. */
	let periodSpellings = [
		{ wrapX: 8 }, { period: 8 }, { wrap: true, period: 8 },
		{ wrap: { width: NOISE_W, scale: NOISE_SCALE } }, { periodic: 8 }
	];
	let same = true;
	ROT.RNG.setSeed(5);
	const canonical = new ROT.Noise.Simplex({ period: 8 });
	periodSpellings.forEach(function (opts) {
		ROT.RNG.setSeed(5);
		const n = new ROT.Noise.Simplex(opts);
		if (n._wrapPeriod !== 8) { same = false; }
		for (let k = 0; k < 20; k++) {
			if (Math.abs(n.get(k / 5, k / 7) - canonical.get(k / 5, k / 7)) > 1e-15) { same = false; }
		}
	});
	check("all wrap option spellings are equivalent", same);
}

/* ---------------------------------------------------------------------------
 * Cellular
 * ------------------------------------------------------------------------- */
function buildInitial(ROT, w, h, seed) {
	/* The user's scenario: a fixed initial set of cells. */
	ROT.RNG.setSeed(seed);
	const cells = [];
	for (let x = 0; x < w; x++) {
		/* Each row is shifted differently so the pattern is not accidentally symmetric. */
		for (let y = 0; y < h; y++) {
			if (ROT.RNG.getUniform() < 0.5) { cells.push([x, y, 1]); }
		}
	}
	return cells;
}

function fillFrom(g, w, cells, shift) {
	cells.forEach(function (c) { g.set((c[0] + shift) % w, c[1], c[2]); });
}

function readMap(g) {
	const out = new Map();
	g._serviceCallback(function (x, y, v) { out.set(x + "," + y, v); });
	return out;
}

function testCellularTranslate(ROT, topo, w, h, runs, shifts) {
	/* For hex topology, a translation is only symmetry-equivalent when the
	 * horizontal shift keeps cell parity (even shift); odd shifts move cells
	 * onto the other row's lattice. */
	const effectiveShifts = (topo === 6 ? shifts.filter(s => s % 2 === 0) : shifts);
	const cells = buildInitial(ROT, w, h, 1234);
	let worst = 0;
	effectiveShifts.forEach(function (shift) {
		const a = new ROT.Map.Cellular(w, h, { topology: topo, wrapX: true });
		const b = new ROT.Map.Cellular(w, h, { topology: topo, wrapX: true });
		fillFrom(a, w, cells, 0);
		fillFrom(b, w, cells, shift);
		for (let k = 0; k < runs; k++) { a.create(); b.create(); }
		const A = readMap(a), B = readMap(b);
		let mismatch = 0;
		const x0 = (topo === 6 ? 0 : 0);
		for (let x = 0; x < w; x++) {
			for (let y = 0; y < h; y++) {
				if (topo === 6 && (((x - y) % 2) + 2) % 2 !== 0) { continue; }
				const target = ((x + shift) % w) + "," + y;
				if (A.get(x + "," + y) !== B.get(target)) { mismatch++; }
			}
		}
		worst = Math.max(worst, mismatch);
	});
	check("topology " + topo + ": shifted initial grid evolves to the shifted grid (" +
		runs + " generations, shifts " + (topo === 6 ? "even " : "") + effectiveShifts.join("/") + ")",
		worst === 0, worst === 0 ? "" : "mismatches " + worst);
}

function neighborsOf(ROT, topo, x, y, w) {
	return ROT.DIRS[topo].map((d) => [((x + d[0]) % w + w) % w, y + d[1]]);
}

function testCellularSeamNeighbors(ROT, topo, w, h) {
	/* Compare a seam cell's neighborhood with and without wrapping: for a map
	 * that is fully alive, the wrapped count must be the full topology degree,
	 * while the unwrapped count is smaller on the left and right edges. */
	const cells = [];
	for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) { cells.push([x, y, 1]); } }
	const unwrapped = new ROT.Map.Cellular(w, h, { topology: topo });
	const wrapped = new ROT.Map.Cellular(w, h, { topology: topo, wrapX: true });
	cells.forEach(function (c) { unwrapped.set(c[0], c[1], c[2]); wrapped.set(c[0], c[1], c[2]); });
	const degree = ROT.DIRS[topo].length;
	if (topo !== 6) {
		const plain = unwrapped._getNeighbors(0, 1);
		const wrap = wrapped._getNeighbors(0, 1);
		check("topology " + topo + ": seam cell gains its wrapped neighbors",
			wrap === degree && plain < degree,
			"unwrapped " + plain + " -> wrapped " + wrap + " of " + degree);
	} else {
		check("topology 6: seam cell gains its wrapped neighbors",
			wrapped._getNeighbors(0, 1) === degree, "wrapped " + wrapped._getNeighbors(0, 1) + " of " + degree);
	}
	/* The same cell away from the seam must be unaffected by the option. */
	let interiorSame = true;
	const margin = (topo === 6 ? 2 : 1);
	for (let x = margin; x < w - margin; x++) {
		for (let y = 1; y < h - 1; y++) {
			if (topo === 6 && (((x - y) % 2) + 2) % 2 !== 0) { continue; }
			if (unwrapped._getNeighbors(x, y) !== wrapped._getNeighbors(x, y)) { interiorSame = false; }
		}
	}
	check("topology " + topo + ": interior neighbor counts are unaffected", interiorSame);

	/* Symmetry: x is a neighbor of y iff y is a neighbor of x (wrapped). */
	const a = new ROT.Map.Cellular(w, h, { topology: topo, wrapX: true });
	ROT.RNG.setSeed(31);
	for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) { a.set(x, y, ROT.RNG.getUniform() < 0.5 ? 1 : 0); } }
	let symOk = true;
	for (let x = 0; x < w; x++) {
		for (let y = 0; y < h; y++) {
			if (topo === 6 && (((x - y) % 2) + 2) % 2 !== 0) { continue; }
			neighborsOf(ROT, topo, x, y, w).forEach(function (n) {
				if (n[1] < 0 || n[1] >= h) { return; }
				if (topo === 6 && (((n[0] - n[1]) % 2) + 2) % 2 !== 0) { return; }
				/* If [x,y] is a neighbor of [nx,ny], the reverse must hold too. */
				const back = neighborsOf(ROT, topo, n[0], n[1], w).some(function (m) { return m[0] === x && m[1] === y; });
				if (!back) { symOk = false; }
			});
		}
	}
	check("topology " + topo + ": wrapped neighbor relation is symmetric across the seam", symOk);
}

function testCellularConnect(ROT, topo, w, h, seed, runs) {
	ROT.RNG.setSeed(seed);
	const g = new ROT.Map.Cellular(w, h, { topology: topo, wrapX: true });
	g.randomize(0.5);
	for (let k = 0; k < runs; k++) { g.create(); }
	let outOfRange = 0, tunnels = 0;
	g.connect(null, 0, function (from, to) {
		/* from/to come from the map point arrays; guard against malformed data. */
		if (from[0] < 0 || from[0] >= w || from[1] < 0 || from[1] >= h ||
			to[0] < 0 || to[0] >= w || to[1] < 0 || to[1] >= h) { outOfRange++; }
		tunnels++;
	});
	const free = new Set();
	g._serviceCallback(function (x, y, v) { if (v === 0) { free.add(x + "," + y); } });
	/* Brute-force wrapped BFS over free cells. */
	let connected = true;
	if (free.size) {
		const start = free.values().next().value;
		const seen = new Set([start]);
		const q = [start.split(",").map(Number)];
		while (q.length) {
			const cur = q.pop();
			neighborsOf(ROT, topo, cur[0], cur[1], w).forEach(function (n) {
				if (n[1] < 0 || n[1] >= h) { return; }
				if (topo === 6 && (((n[0] - n[1]) % 2) + 2) % 2 !== 0) { return; }
				const k = n[0] + "," + n[1];
				if (free.has(k) && !seen.has(k)) { seen.add(k); q.push(n); }
			});
		}
		connected = (seen.size === free.size);
	}
	check("topology " + topo + ": connect reaches every free cell across the seam",
		connected, free.size + " free cells, " + tunnels + " tunnel(s)");
	check("topology " + topo + ": all tunnel callback coordinates stay in range",
		outOfRange === 0, outOfRange + " out-of-range");
}

function testCellularSeamShortcut(ROT, topo, w, h) {
	/* Two islands close to the seam. The direct route is two cells (across the
	 * seam); the long way round is w-4 cells. Tunnels must use the seam. */
	const g = new ROT.Map.Cellular(w, h, { topology: topo, wrapX: true });
	for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) { g.set(x, y, 1); } }
	const right = [w - 2, w - 4];
	const left = [2, 4];
	/* Pick rows consistent with the hex lattice. */
	const rows = (topo === 6 ? [4, 6] : [4, 5, 6]);
	rows.forEach(function (y) {
		right.forEach(function (x) {
			if (topo === 6 && (((x - y) % 2) + 2) % 2 !== 0) { return; }
			g.set(x, y, 0);
		});
		left.forEach(function (x) {
			if (topo === 6 && (((x - y) % 2) + 2) % 2 !== 0) { return; }
			g.set(x, y, 0);
		});
	});
	const before = new Set();
	const beforeCells = readMap(g);
	beforeCells.forEach(function (v, k) { if (v === 0) { before.add(k); } });
	g.connect(null, 0);
	const after = readMap(g);
	const dug = [];
	after.forEach(function (v, k) {
		if (v === 0 && !before.has(k)) { dug.push(k.split(",").map(Number)); }
	});
	const seamDug = dug.filter((p) => p[0] === 0 || p[0] === w - 1);
	const outOfRange = dug.filter((p) => p[0] < 0 || p[0] >= w || p[1] < 0 || p[1] >= h);
	check("topology " + topo + ": tunnel takes the shorter way across the seam",
		seamDug.length > 0 && outOfRange.length === 0,
		"seam cells " + seamDug.length + ", dug " + dug.length);
	if (topo === 6) {
		const offLattice = dug.filter((p) => (((p[0] - p[1]) % 2) + 2) % 2 !== 0);
		check("topology 6: tunnel cells stay on the hex lattice", offLattice.length === 0);
	}
}

/* ---------------------------------------------------------------------------
 * Pathfinding
 * ------------------------------------------------------------------------- */
function onLattice(topo, x, y) {
	return topo !== 6 || (((x - y) % 2) + 2) % 2 === 0;
}

function wrappedStep(topo, x, y, dir, w) {
	return [((x + dir[0]) % w + w) % w, y + dir[1]];
}

function bfsSteps(ROT, sx, sy, tx, ty, topo, w, h, pass) {
	const seen = new Set([sx + "," + sy]);
	const q = [[sx, sy]];
	let depth = 0;
	while (q.length) {
		const next = [];
		for (const [x, y] of q) {
			if (x === tx && y === ty) { return depth; }
			for (const d of ROT.DIRS[topo]) {
				const [nx, ny] = wrappedStep(topo, x, y, d, w);
				if (nx < 0 || nx >= w || ny < 0 || ny >= h) { continue; }
				if (!onLattice(topo, nx, ny)) { continue; }
				const k = nx + "," + ny;
				if (seen.has(k)) { continue; }
				/* rot.js seeds the target into the open set regardless of passability. */
				if (!pass(nx, ny) && !(nx === tx && ny === ty)) { continue; }
				seen.add(k);
				next.push([nx, ny]);
			}
		}
		q.length = 0;
		for (const p of next) { q.push(p); }
		depth++;
	}
	return null;
}

function validatePath(ROT, path, sx, sy, tx, ty, topo, w, h, pass) {
	if (path.length === 0) { return "empty path"; }
	if (path[0][0] !== sx || path[0][1] !== sy) { return "wrong start " + path[0]; }
	const last = path[path.length - 1];
	if (last[0] !== tx || last[1] !== ty) { return "wrong end " + last; }
	for (const [x, y] of path) {
		if (x < 0 || x >= w || y < 0 || y >= h) { return "out of range " + x + "," + y; }
		if (!onLattice(topo, x, y)) { return "off lattice " + x + "," + y; }
		if (!pass(x, y) && !(x === tx && y === ty)) { return "impassable " + x + "," + y; }
	}
	for (let i = 1; i < path.length; i++) {
		const [ax, ay] = path[i - 1], [bx, by] = path[i];
		const ok = ROT.DIRS[topo].some(function (d) {
			const [nx, ny] = wrappedStep(topo, ax, ay, d, w);
			return nx === bx && ny === by;
		});
		if (!ok) { return "non-adjacent step " + ax + "," + ay + " -> " + bx + "," + by; }
	}
	return null;
}

function runPath(Kind, opts, sx, sy, tx, ty, pass) {
	const pf = new Kind(tx, ty, pass, opts);
	const path = [];
	pf.compute(sx, sy, function (x, y) { path.push([x, y]); });
	return path;
}

function testPath(ROT) {
	console.log("\nPath wrapping");
	ROT.RNG.setSeed(90210);
	const W4 = 37, W8 = 79, W6 = 52; /* hex must have even width */
	const H = 24;
	let total = 0, bad = 0;
	let firstBad = null;
	const kinds = [["AStar", ROT.Path.AStar], ["Dijkstra", ROT.Path.Dijkstra]];
	const scen = [
		["4", 4, W4], ["6", 6, W6], ["8", 8, W8]
	];
	for (const [name, topo, w] of scen) {
		for (const scenario of ["open", "walls"]) {
			const pass = scenario === "open"
				? function (x, y) { return y >= 0 && y < H; }
				: function (x, y) { return y >= 0 && y < H && !((x * 7 + y * 13) % 11 === 0); };
			for (let k = 0; k < 30; k++) {
				let sx, sy, tx, ty;
				do { sx = ROT.RNG.getUniformInt(0, w - 1); sy = ROT.RNG.getUniformInt(0, H - 1); } while (!onLattice(topo, sx, sy));
				do { tx = ROT.RNG.getUniformInt(0, w - 1); ty = ROT.RNG.getUniformInt(0, H - 1); } while (!onLattice(topo, tx, ty));
				if (!pass(sx, sy)) { continue; }
				const expected = bfsSteps(ROT, sx, sy, tx, ty, topo, w, H, pass);
				for (const [kname, Kind] of kinds) {
					const path = runPath(Kind, { topology: topo, wrapX: true, width: w }, sx, sy, tx, ty, pass);
					const err = validatePath(ROT, path, sx, sy, tx, ty, topo, w, H, pass);
					total++;
					if (err) { bad++; if (!firstBad) { firstBad = { topo, scenario, kind: kname, sx, sy, tx, ty, err }; } continue; }
					if (expected !== null && path.length !== expected + 1) {
						bad++;
						if (!firstBad) { firstBad = { topo, scenario, kind: kname, sx, sy, tx, ty, err: "length " + (path.length - 1) + " != " + expected }; }
					}
					if (expected === null && path.length > 0) { bad++; }
				}
			}
		}
	}
	check("AStar and Dijkstra match brute-force wrapped BFS (all topologies)", bad === 0,
		total + " path(s), " + bad + " mismatch" + (firstBad ? ": " + JSON.stringify(firstBad) : ""));

	/* The user's specific example: column 1 -> column 78, same row, width 80. */
	const WS = 80, HS = 10;
	const passS = function (x, y) { return y >= 0 && y < HS; };
	const shortPath = runPath(ROT.Path.AStar, { topology: 8, wrapX: true, width: WS }, 1, 4, 78, 4, passS);
	check("row wrap 1 -> 78 yields the 4-cell way round", shortPath.length === 4,
		"length " + shortPath.length + " " + JSON.stringify(shortPath));
	const straight = runPath(ROT.Path.AStar, { topology: 8, width: WS, wrapX: false }, 1, 4, 78, 4, passS);
	check("default (unwrapped) path stays the old 78-cell route", straight.length === 78,
		"length " + straight.length);

	/* Every emitted coordinate and step is inside the map for a seam crossing. */
	const cross = runPath(ROT.Path.Dijkstra, { topology: 4, wrapX: true, width: WS }, 0, 5, WS - 1, 5, passS);
	check("4-topology seam step emits in-range, adjacent cells",
		cross.every((p) => p[0] >= 0 && p[0] < WS) && cross.length === 2,
		JSON.stringify(cross));

	/* Hex wrapped width is even. */
	const passHex = function (x, y) { return y >= 0 && y < H; };
	let hexBad = 0;
	for (let k = 0; k < 20; k++) {
		let sx = ROT.RNG.getUniformInt(0, W6 - 1), sy = ROT.RNG.getUniformInt(0, H - 1);
		while (!onLattice(6, sx, sy)) { sx++; }
		let tx = ROT.RNG.getUniformInt(0, W6 - 1), ty = ROT.RNG.getUniformInt(0, H - 1);
		while (!onLattice(6, tx, ty)) { tx++; }
		const path = runPath(ROT.Path.AStar, { topology: 6, wrapX: true, width: W6 }, sx, sy, tx, ty, passHex);
		if (validatePath(ROT, path, sx, sy, tx, ty, 6, W6, H, passHex)) { hexBad++; }
	}
	check("hex map with even wrapped width joins up at the seam", hexBad === 0, hexBad + " bad");
}

/* ---------------------------------------------------------------------------
 * Backward compatibility
 * ------------------------------------------------------------------------- */
function testBackwardCompatibility(ROT) {
	console.log("\nBackward compatibility (options omitted)");

	const C = ROT.Map.Cellular;
	function cellMap(topo, oddWidth) {
		ROT.RNG.setSeed(12345);
		const w = oddWidth ? 33 : 64, h = 32;
		const m = new C(w, h, { topology: topo });
		m.randomize(0.53);
		for (let k = 0; k < 4; k++) { m.create(); }
		let text = "";
		m.create(function (x, y, v) { text += x + "," + y + "," + v + ";"; });
		return text;
	}
	check("Cellular topology 4 unchanged", hash(cellMap(4, false)) === REFERENCE.cell4);
	check("Cellular topology 6 unchanged", hash(cellMap(6, false)) === REFERENCE.cell6);
	check("Cellular topology 8 unchanged", hash(cellMap(8, false)) === REFERENCE.cell8);
	check("Cellular odd-width map unchanged", hash(cellMap(8, true)) === REFERENCE.cell8odd);

	function connected(topo) {
		ROT.RNG.setSeed(777);
		const w = 64, h = 32;
		const m = new C(w, h, { topology: topo });
		m.randomize(0.5);
		for (let k = 0; k < 3; k++) { m.create(); }
		let tunnels = "";
		m.connect(null, 0, function (a, b) { tunnels += a + "|" + b + ";"; });
		let text = "";
		m._serviceCallback(function (x, y, v) { text += x + "," + y + "," + v + ";"; });
		return text + "%%" + tunnels;
	}
	check("Cellular connect topology 4 unchanged", hash(connected(4)) === REFERENCE.connect4);
	check("Cellular connect topology 6 unchanged", hash(connected(6)) === REFERENCE.connect6);
	check("Cellular connect topology 8 unchanged", hash(connected(8)) === REFERENCE.connect8);

	/* Path fixtures copied from tests/spec/path.js. */
	const MAP48 = [
		[0,0,0,0,0], [0,1,0,1,0], [0,1,0,1,0], [0,1,1,1,0], [0,0,0,0,0],
		[0,1,1,1,0], [0,1,0,1,0], [0,1,1,1,0]
	];
	const pass48 = function (x, y) { return x >= 0 && y >= 0 && x < MAP48.length && y < MAP48[0].length && MAP48[x][y] === 0; };
	const MAP6 = [
		[0,null,0,null,0], [null,0,null,1,null], [0,null,0,null,1], [null,1,null,0,null],
		[0,null,1,null,1], [null,1,null,0,null], [1,null,0,null,1], [null,0,null,1,null],
		[0,null,0,null,0], [null,0,null,0,null], [0,null,0,null,0]
	];
	const pass6 = function (x, y) { return x >= 0 && y >= 0 && x < MAP6.length && y < MAP6[0].length && MAP6[x][y] === 0; };

	function pathHash(Kind, topo, tx, ty, fx, fy, pass) {
		const pf = new Kind(tx, ty, pass, { topology: topo });
		let seq = "";
		pf.compute(fx, fy, function (x, y) { seq += x + "," + y + ";"; });
		return hash(seq);
	}
	check("AStar topology 4 unchanged", pathHash(ROT.Path.AStar, 4, 4, 4, 0, 1, pass48) === REFERENCE.astar4);
	check("AStar topology 6 unchanged", pathHash(ROT.Path.AStar, 6, 8, 4, 4, 0, pass6) === REFERENCE.astar6);
	check("AStar topology 8 unchanged", pathHash(ROT.Path.AStar, 8, 4, 4, 0, 1, pass48) === REFERENCE.astar8);
	check("Dijkstra topology 4 unchanged", pathHash(ROT.Path.Dijkstra, 4, 4, 4, 0, 1, pass48) === REFERENCE.dijkstra4);
	check("Dijkstra topology 6 unchanged", pathHash(ROT.Path.Dijkstra, 6, 8, 4, 4, 0, pass6) === REFERENCE.dijkstra6);
	check("Dijkstra topology 8 unchanged", pathHash(ROT.Path.Dijkstra, 8, 4, 4, 0, 1, pass48) === REFERENCE.dijkstra8);

	let visits = 0;
	const vpass = function (x, y) { visits++; return true; };
	const a = new ROT.Path.AStar(0, 0, vpass);
	a.compute(50, 0, function () {});
	check("AStar visit count unchanged", visits === REFERENCE.visits, visits + " visits");

	ROT.RNG.setSeed(4);
	const d = new ROT.Path.Dijkstra(4, 4, pass48, { topology: 8 });
	let p1 = "", p2 = "";
	d.compute(0, 1, function (x, y) { p1 += x + "," + y + ";"; });
	d.compute(2, 2, function (x, y) { p2 += x + "," + y + ";"; });
	check("Dijkstra cached multi-compute order unchanged", hash(p1 + "%%" + p2) === REFERENCE.dijkstraCache);
}

/* ---------------------------------------------------------------------------
 * Main
 * ------------------------------------------------------------------------- */
(async function main() {
	const ROT = await loadLib();
	console.log("Loaded compiled library from lib/");

	testNoise(ROT);

	console.log("\nMap.Cellular horizontal wrapping");
	[4, 8, 6].forEach(function (topo) {
		testCellularTranslate(ROT, topo, 32, 16, 4, [1, 5, 11, 16, 31]);
	});
	[4, 8, 6].forEach(function (topo) {
		testCellularSeamNeighbors(ROT, topo, 32, 16);
	});
	[4, 8, 6].forEach(function (topo) {
		testCellularConnect(ROT, topo, 64, 32, 7, 4);
	});
	[4, 8, 6].forEach(function (topo) {
		testCellularSeamShortcut(ROT, topo, 40, 12);
	});

	testPath(ROT);
	testBackwardCompatibility(ROT);

	console.log("\n----------------------------------------");
	console.log((failures === 0 ? "PASS" : "FAIL") + " - " + (checks - failures) + "/" + checks + " checks passed");
	process.exitCode = (failures === 0 ? 0 : 1);
})().catch(function (e) {
	console.error(e);
	process.exitCode = 1;
});
