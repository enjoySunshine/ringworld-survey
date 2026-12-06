import { DIRS } from "../constants.js";
import { mod } from "../util.js";

export type ComputeCallback = (x: number, y: number) => any;
export type PassableCallback = (x: number, y: number) => boolean;

export interface Options {
	topology: 4 | 6 | 8;
	/** Wrap the map horizontally (east-west is a loop). */
	wrapX: boolean | number | WrapConfig;
	/** Aliases of wrapX */
	wrap: boolean | number | WrapConfig;
	horizontalWrap: boolean | number | WrapConfig;
	wrapAround: boolean | number | WrapConfig;
	periodic: boolean | number | WrapConfig;
	torus: boolean | number | WrapConfig;
	/** Map width; required (or inferable from a numeric wrap option) when wrapping. */
	width?: number;
	/** Aliases of width */
	mapWidth?: number;
	period?: number;
}

export interface WrapConfig {
	width?: number;
	/** Aliases of width */
	mapWidth?: number;
	period?: number;
	wrap?: boolean;
	wrapX?: boolean;
}

function truthyWrap(value: any): boolean {
	if (value === true || value === "1" || value === "true") { return true; }
	if (typeof value == "number") { return value > 0; }
	if (value && typeof value == "object") { return (value.wrap !== false && value.wrapX !== false); }
	return false;
}

/**
 * @class Abstract pathfinder
 * @param {int} toX Target X coord
 * @param {int} toY Target Y coord
 * @param {function} passableCallback Callback to determine map passability
 * @param {object} [options]
 * @param {int} [options.topology=8]
 * @param {boolean} [options.wrapX] Wrap the horizontal axis; requires options.width
 */
export default abstract class Path {
	_toX: number;
	_toY: number;
	_passableCallback: PassableCallback;
	_options: Options;
	_dirs: number[][];
	_wrapX: boolean = false;
	_width: number = 0;
	_rawOptions: Partial<Options> = {};

	constructor(toX: number, toY: number, passableCallback: PassableCallback, options: Partial<Options> = {}) {
		this._toX = toX;
		this._toY = toY;
		this._passableCallback = passableCallback;
		this._rawOptions = options;
		this._options = Object.assign({
			topology: 8,
			wrapX: false,
			wrap: false,
			horizontalWrap: false,
			wrapAround: false,
			periodic: false,
			torus: false,
			width: 0
		}, options);

		this._dirs = DIRS[this._options.topology];
		if (this._options.topology == 8) { /* reorder dirs for more aesthetic result (vertical/horizontal first) */
			this._dirs = [
				this._dirs[0],
				this._dirs[2],
				this._dirs[4],
				this._dirs[6],
				this._dirs[1],
				this._dirs[3],
				this._dirs[5],
				this._dirs[7]
			]
		}

		this._setupWrap();
		if (this._wrapX) { this._toX = mod(this._toX, this._width); }
	}

	_setupWrap() {
		let names = ["wrapX", "wrap", "horizontalWrap", "wrapAround", "periodic", "torus"];

		/* Only user-provided values count as flags. */
		let flags: any[] = [];
		let flagSeen = false;
		for (let i=0;i<names.length;i++) {
			let name = names[i];
			if (Object.prototype.hasOwnProperty.call(this._rawOptions, name)) {
				flags.push((this._rawOptions as any)[name]);
				flagSeen = true;
			}
		}

		let width: number | undefined;
		let raw = this._rawOptions;
		if ((raw.width ?? 0) > 0) { width = raw.width; }
		if (width === undefined && (raw.mapWidth ?? 0) > 0) { width = raw.mapWidth; }
		if (width === undefined && (raw.period ?? 0) > 0) { width = raw.period; }

		/* A config object may carry the width itself. */
		for (let i=0;i<flags.length;i++) {
			let flag = flags[i];
			if (flag && typeof flag == "object") {
				let cfg = flag as WrapConfig;
				width = width || cfg.width || cfg.mapWidth || cfg.period;
			} else if (typeof flag == "number" && flag > 0) {
				width = width || flag;
			}
		}

		if (width === undefined || !(width > 0)) { return; }

		this._width = width;

		/* Providing only a width/period is an opt-in signal (as for noise). */
		let enabled = !flagSeen;
		for (let i=0;i<flags.length;i++) {
			if (truthyWrap(flags[i])) { enabled = true; }
		}

		this._wrapX = enabled;
	}

	/**
	 * Compute a path from a given point
	 * @param {int} fromX
	 * @param {int} fromY
	 * @param {function} callback Will be called for every path item with arguments "x" and "y"
	 */
	abstract compute(fromX: number, fromY: number, callback: ComputeCallback): void;

	_getNeighbors(cx: number, cy: number) {
		let result = [];
		for (let i=0;i<this._dirs.length;i++) {
			let dir = this._dirs[i];
			let x = cx + dir[0];
			let y = cy + dir[1];

			if (this._wrapX) { x = mod(x, this._width); }
			if (!this._passableCallback(x, y)) { continue; }
			result.push([x, y]);
		}

		return result;
	}

	/**
	 * Signed horizontal offset with the closer of the two ways around the map.
	 */
	_deltaX(x: number, y: number) {
		let d = x - y;
		if (this._wrapX) {
			d = mod(d + this._width/2, this._width) - this._width/2;
			if (d === -this._width/2) { d = this._width/2; }
		}
		return d;
	}
}
