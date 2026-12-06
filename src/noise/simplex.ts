import Noise from "./noise.js";
import RNG from "../rng.js";
import { mod } from "../util.js";

const F2 = 0.5 * (Math.sqrt(3) - 1);
const G2 = (3 - Math.sqrt(3)) / 6;

const F3 = 1 / 3;
const G3 = 1 / 6;

/* 12 gradients used by the 3D simplex implementation (Ken Perlin / Stefan Gustavson) */
const GRAD3 = [
	[ 1,  1,  0], [-1,  1,  0], [ 1, -1,  0], [-1, -1,  0],
	[ 1,  0,  1], [-1,  0,  1], [ 1,  0, -1], [-1,  0, -1],
	[ 0,  1,  1], [ 0, -1,  1], [ 0,  1, -1], [ 0, -1, -1]
];

interface WrapConfig {
	/** Horizontal period in noise-space units */
	period?: number;
	/** Map width, combined with `scale` to derive the period */
	width?: number;
	/** Number of map cells per noise unit */
	scale?: number;
}

/**
 * Options for horizontal wrapping.
 *
 * Any of `wrap`, `wrapX`, `horizontalWrap`, `periodic` or `torus` can enable the
 * feature. They may be booleans, a numeric period, or a `WrapConfig` object.
 * When a boolean is used, the period is taken from `period`, or from
 * `width / scale`. A bare `width` (optionally with `scale`) also enables
 * wrapping, which makes `new ROT.Noise.Simplex({width: 128, scale: 16})` work.
 */
export interface SimplexOptions extends WrapConfig {
	wrap?: boolean | number | WrapConfig;
	wrapX?: boolean | number | WrapConfig;
	horizontalWrap?: boolean | number | WrapConfig;
	periodic?: boolean | number | WrapConfig;
	torus?: boolean | number | WrapConfig;
	gradients?: number;
}

/**
 * A simple 2d implementation of simplex noise by Ondrej Zara
 *
 * Based on a speed-improved simplex noise algorithm for 2D, 3D and 4D in Java.
 * Which is based on example code by Stefan Gustavson (stegu@itn.liu.se).
 * With Optimisations by Peter Eastman (peastman@drizzle.stanford.edu).
 * Better rank ordering method by Stefan Gustavson in 2012.
 *
 * Optionally, the generator can be made periodic along its horizontal axis:
 * x coordinates then live on a circle whose circumference (in noise-space
 * units) is the supplied period. This makes maps wrap around seamlessly in
 * the east-west direction while leaving the vertical axis unchanged.
 */
export default class Simplex extends Noise {
	_gradients: number[][];
	_indexes: number[];
	_perms: number[];

	_wrapPeriod: number | null;
	_wrapRadius: number;

	/**
	 * @param gradients Random gradients (or an options object)
	 * @param options Options, when the first argument is a gradient count
	 */
	constructor(gradients: number | Partial<SimplexOptions> = 256,
				options: Partial<SimplexOptions> = {}) {
		super();

		let opts: Partial<SimplexOptions>;
		let gradientCount: number;

		if (typeof gradients == "number") {
			opts = options;
			gradientCount = gradients;
		} else {
			opts = gradients || {};
			gradientCount = (typeof opts.gradients == "number" ? opts.gradients : 256);
		}

		this._gradients = [
			[ 0, -1],
			[ 1, -1],
			[ 1,  0],
			[ 1,  1],
			[ 0,  1],
			[-1,  1],
			[-1,  0],
			[-1, -1]
		];

		let permutations = [];
		for (let i=0;i<gradientCount;i++) { permutations.push(i); }
		permutations = RNG.shuffle(permutations);

		this._perms = [];
		this._indexes = [];

		for (let i=0;i<2*gradientCount;i++) {
			this._perms.push(permutations[i % gradientCount]);
			this._indexes.push(this._perms[i] % this._gradients.length);
		}

		this._wrapPeriod = null;
		this._wrapRadius = 0;
		this._setupWrap(opts);
	}

	_setupWrap(options: Partial<SimplexOptions>) {
		let flags: any[] = [
			options.wrap, options.wrapX, options.horizontalWrap,
			options.periodic, options.torus
		];
		let flag: any;
		let explicit = false;
		for (let i=0;i<flags.length;i++) {
			if (flags[i] !== undefined) {
				flag = flags[i];
				explicit = true;
				if (flag !== false && flag !== null && flag !== 0) { break; }
			}
		}

		let period: number | undefined = options.period;
		let width: number | undefined = options.width;
		let scale: number | undefined = options.scale;

		let enabled: boolean;

		if (typeof flag == "number") {
			period = period ?? flag;
			enabled = true;
		} else if (flag && typeof flag == "object") {
			let cfg = flag as WrapConfig;
			period = period ?? cfg.period;
			width = cfg.width ?? width;
			scale = cfg.scale ?? scale;
			enabled = true;
		} else if (explicit) {
			enabled = (flag === true);
		} else {
			/* No flag at all: a period (or width) is the opt-in signal. */
			enabled = (period !== undefined || width !== undefined);
		}

		if (!enabled) { return; }

		if (period === undefined && width !== undefined) {
			period = width / (scale !== undefined && scale > 0 ? scale : 1);
		}

		if (period !== undefined && isFinite(period) && period > 0) {
			this._wrapPeriod = period;
			this._wrapRadius = period / (2 * Math.PI);
		}
	}

	/**
	 * Set (or clear) the horizontal period, in noise-space units.
	 * Passing a non-positive or non-finite value disables wrapping.
	 * @param period
	 */
	setPeriod(period: number) {
		if (isFinite(period) && period > 0) {
			this._wrapPeriod = period;
			this._wrapRadius = period / (2 * Math.PI);
		} else {
			this._wrapPeriod = null;
			this._wrapRadius = 0;
		}
		return this;
	}

	/** Enable horizontal wrapping. Alias of setPeriod. */
	setWrapX(period: number) { return this.setPeriod(period); }

	get(xin: number, yin: number) {
		if (this._wrapPeriod !== null) { return this._getWrapped(xin, yin); }

		let perms = this._perms;
		let indexes = this._indexes;
		let count = perms.length/2;

		let n0 =0, n1 = 0, n2 = 0, gi; // Noise contributions from the three corners

		// Skew the input space to determine which simplex cell we're in
		let s = (xin + yin) * F2; // Hairy factor for 2D
		let i = Math.floor(xin + s);
		let j = Math.floor(yin + s);
		let t = (i + j) * G2;
		let X0 = i - t; // Unskew the cell origin back to (x,y) space
		let Y0 = j - t;
		let x0 = xin - X0; // The x,y distances from the cell origin
		let y0 = yin - Y0;

		// For the 2D case, the simplex shape is an equilateral triangle.
		// Determine which simplex we are in.
		let i1, j1; // Offsets for second (middle) corner of simplex in (i,j) coords
		if (x0 > y0) {
			i1 = 1;
			j1 = 0;
		} else { // lower triangle, XY order: (0,0)->(1,0)->(1,1)
			i1 = 0;
			j1 = 1;
		} // upper triangle, YX order: (0,0)->(0,1)->(1,1)

		// A step of (1,0) in (i,j) means a step of (1-c,-c) in (x,y), and
		// a step of (0,1) in (i,j) means a step of (-c,1-c) in (x,y), where
		// c = (3-sqrt(3))/6
		let x1 = x0 - i1 + G2; // Offsets for middle corner in (x,y) unskewed coords
		let y1 = y0 - j1 + G2;
		let x2 = x0 - 1 + 2*G2; // Offsets for last corner in (x,y) unskewed coords
		let y2 = y0 - 1 + 2*G2;

		// Work out the hashed gradient indices of the three simplex corners
		let ii = mod(i, count);
		let jj = mod(j, count);

		// Calculate the contribution from the three corners
		let t0 = 0.5 - x0*x0 - y0*y0;
		if (t0 >= 0) {
			t0 *= t0;
			gi = indexes[ii+perms[jj]];
			let grad = this._gradients[gi];
			n0 = t0 * t0 * (grad[0] * x0 + grad[1] * y0);
		}

		let t1 = 0.5 - x1*x1 - y1*y1;
		if (t1 >= 0) {
			t1 *= t1;
			gi = indexes[ii+i1+perms[jj+j1]];
			let grad = this._gradients[gi];
			n1 = t1 * t1 * (grad[0] * x1 + grad[1] * y1);
		}

		let t2 = 0.5 - x2*x2 - y2*y2;
		if (t2 >= 0) {
			t2 *= t2;
			gi = indexes[ii+1+perms[jj+1]];
			let grad = this._gradients[gi];
			n2 = t2 * t2 * (grad[0] * x2 + grad[1] * y2);
		}

		// Add contributions from each corner to get the final noise value.
		// The result is scaled to return values in the interval [-1,1].
		return 70 * (n0 + n1 + n2);
	}

	/**
	 * Periodic horizontal sampling: x is mapped onto a circle (radius is the
	 * period divided by 2*pi), so x and x+period yield the same angle and thus
	 * the same value. The vertical coordinate is used unchanged.
	 */
	_getWrapped(xin: number, yin: number) {
		let period = this._wrapPeriod as number;
		let x = mod(xin, period);
		let theta = 2 * Math.PI * x / period;
		let r = this._wrapRadius;

		return this._get3D(r * Math.cos(theta), r * Math.sin(theta), yin);
	}

	_gradient3(i: number, j: number, k: number, count: number) {
		let perms = this._perms;
		let indexes = this._indexes;
		let jk = mod(j + perms[mod(k, count)], count);
		let gi = indexes[mod(i + perms[jk], count)];
		return GRAD3[gi % GRAD3.length];
	}

	/**
	 * Standard 3D simplex noise, sharing the permutation table of this instance.
	 */
	_get3D(x: number, y: number, z: number) {
		let count = this._perms.length / 2;

		let s = (x + y + z) * F3;
		let i = Math.floor(x + s);
		let j = Math.floor(y + s);
		let k = Math.floor(z + s);
		let t = (i + j + k) * G3;
		let X0 = i - t;
		let Y0 = j - t;
		let Z0 = k - t;
		let x0 = x - X0;
		let y0 = y - Y0;
		let z0 = z - Z0;

		let i1, j1, k1, i2, j2, k2;

		if (x0 >= y0) {
			if (y0 >= z0) {
				i1 = 1; j1 = 0; k1 = 0;
				i2 = 1; j2 = 1; k2 = 0;
			} else if (x0 >= z0) {
				i1 = 1; j1 = 0; k1 = 0;
				i2 = 1; j2 = 0; k2 = 1;
			} else {
				i1 = 0; j1 = 0; k1 = 1;
				i2 = 1; j2 = 0; k2 = 1;
			}
		} else {
			if (y0 < z0) {
				i1 = 0; j1 = 0; k1 = 1;
				i2 = 0; j2 = 1; k2 = 1;
			} else if (x0 < z0) {
				i1 = 0; j1 = 1; k1 = 0;
				i2 = 0; j2 = 1; k2 = 1;
			} else {
				i1 = 0; j1 = 1; k1 = 0;
				i2 = 1; j2 = 1; k2 = 0;
			}
		}

		let x1 = x0 - i1 + G3;
		let y1 = y0 - j1 + G3;
		let z1 = z0 - k1 + G3;
		let x2 = x0 - i2 + 2*G3;
		let y2 = y0 - j2 + 2*G3;
		let z2 = z0 - k2 + 2*G3;
		let x3 = x0 - 1 + 3*G3;
		let y3 = y0 - 1 + 3*G3;
		let z3 = z0 - 1 + 3*G3;

		let n0 = 0, n1 = 0, n2 = 0, n3 = 0;
		let tt, grad;

		tt = 0.6 - x0*x0 - y0*y0 - z0*z0;
		if (tt >= 0) {
			tt *= tt;
			grad = this._gradient3(i, j, k, count);
			n0 = tt * tt * (grad[0]*x0 + grad[1]*y0 + grad[2]*z0);
		}

		tt = 0.6 - x1*x1 - y1*y1 - z1*z1;
		if (tt >= 0) {
			tt *= tt;
			grad = this._gradient3(i + i1, j + j1, k + k1, count);
			n1 = tt * tt * (grad[0]*x1 + grad[1]*y1 + grad[2]*z1);
		}

		tt = 0.6 - x2*x2 - y2*y2 - z2*z2;
		if (tt >= 0) {
			tt *= tt;
			grad = this._gradient3(i + i2, j + j2, k + k2, count);
			n2 = tt * tt * (grad[0]*x2 + grad[1]*y2 + grad[2]*z2);
		}

		tt = 0.6 - x3*x3 - y3*y3 - z3*z3;
		if (tt >= 0) {
			tt *= tt;
			grad = this._gradient3(i + 1, j + 1, k + 1, count);
			n3 = tt * tt * (grad[0]*x3 + grad[1]*y3 + grad[2]*z3);
		}

		/* Keep the same [-1, 1] contract as the 2D implementation. */
		let result = 32 * (n0 + n1 + n2 + n3);
		return result < -1 ? -1 : (result > 1 ? 1 : result);
	}
}
