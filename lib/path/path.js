import { DIRS } from "../constants.js";
import { mod } from "../util.js";
function truthyWrap(value) {
    if (value === true || value === "1" || value === "true") {
        return true;
    }
    if (typeof value == "number") {
        return value > 0;
    }
    if (value && typeof value == "object") {
        return (value.wrap !== false && value.wrapX !== false);
    }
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
export default class Path {
    constructor(toX, toY, passableCallback, options = {}) {
        this._wrapX = false;
        this._width = 0;
        this._rawOptions = {};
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
            ];
        }
        this._setupWrap();
        if (this._wrapX) {
            this._toX = mod(this._toX, this._width);
        }
    }
    _setupWrap() {
        var _a, _b, _c;
        let names = ["wrapX", "wrap", "horizontalWrap", "wrapAround", "periodic", "torus"];
        /* Only user-provided values count as flags. */
        let flags = [];
        let flagSeen = false;
        for (let i = 0; i < names.length; i++) {
            let name = names[i];
            if (Object.prototype.hasOwnProperty.call(this._rawOptions, name)) {
                flags.push(this._rawOptions[name]);
                flagSeen = true;
            }
        }
        let width;
        let raw = this._rawOptions;
        if (((_a = raw.width) !== null && _a !== void 0 ? _a : 0) > 0) {
            width = raw.width;
        }
        if (width === undefined && ((_b = raw.mapWidth) !== null && _b !== void 0 ? _b : 0) > 0) {
            width = raw.mapWidth;
        }
        if (width === undefined && ((_c = raw.period) !== null && _c !== void 0 ? _c : 0) > 0) {
            width = raw.period;
        }
        /* A config object may carry the width itself. */
        for (let i = 0; i < flags.length; i++) {
            let flag = flags[i];
            if (flag && typeof flag == "object") {
                let cfg = flag;
                width = width || cfg.width || cfg.mapWidth || cfg.period;
            }
            else if (typeof flag == "number" && flag > 0) {
                width = width || flag;
            }
        }
        if (width === undefined || !(width > 0)) {
            return;
        }
        this._width = width;
        /* Providing only a width/period is an opt-in signal (as for noise). */
        let enabled = !flagSeen;
        for (let i = 0; i < flags.length; i++) {
            if (truthyWrap(flags[i])) {
                enabled = true;
            }
        }
        this._wrapX = enabled;
    }
    _getNeighbors(cx, cy) {
        let result = [];
        for (let i = 0; i < this._dirs.length; i++) {
            let dir = this._dirs[i];
            let x = cx + dir[0];
            let y = cy + dir[1];
            if (this._wrapX) {
                x = mod(x, this._width);
            }
            if (!this._passableCallback(x, y)) {
                continue;
            }
            result.push([x, y]);
        }
        return result;
    }
    /**
     * Signed horizontal offset with the closer of the two ways around the map.
     */
    _deltaX(x, y) {
        let d = x - y;
        if (this._wrapX) {
            d = mod(d + this._width / 2, this._width) - this._width / 2;
            if (d === -this._width / 2) {
                d = this._width / 2;
            }
        }
        return d;
    }
}
