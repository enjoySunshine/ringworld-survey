import Noise from "./noise.js";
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
    constructor(gradients?: number | Partial<SimplexOptions>, options?: Partial<SimplexOptions>);
    _setupWrap(options: Partial<SimplexOptions>): void;
    /**
     * Set (or clear) the horizontal period, in noise-space units.
     * Passing a non-positive or non-finite value disables wrapping.
     * @param period
     */
    setPeriod(period: number): this;
    /** Enable horizontal wrapping. Alias of setPeriod. */
    setWrapX(period: number): this;
    get(xin: number, yin: number): number;
    /**
     * Periodic horizontal sampling: x is mapped onto a circle (radius is the
     * period divided by 2*pi), so x and x+period yield the same angle and thus
     * the same value. The vertical coordinate is used unchanged.
     */
    _getWrapped(xin: number, yin: number): number;
    _gradient3(i: number, j: number, k: number, count: number): number[];
    /**
     * Standard 3D simplex noise, sharing the permutation table of this instance.
     */
    _get3D(x: number, y: number, z: number): number;
}
export {};
