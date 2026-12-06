export declare type ComputeCallback = (x: number, y: number) => any;
export declare type PassableCallback = (x: number, y: number) => boolean;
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
    _wrapX: boolean;
    _width: number;
    _rawOptions: Partial<Options>;
    constructor(toX: number, toY: number, passableCallback: PassableCallback, options?: Partial<Options>);
    _setupWrap(): void;
    /**
     * Compute a path from a given point
     * @param {int} fromX
     * @param {int} fromY
     * @param {function} callback Will be called for every path item with arguments "x" and "y"
     */
    abstract compute(fromX: number, fromY: number, callback: ComputeCallback): void;
    _getNeighbors(cx: number, cy: number): number[][];
    /**
     * Signed horizontal offset with the closer of the two ways around the map.
     */
    _deltaX(x: number, y: number): number;
}
