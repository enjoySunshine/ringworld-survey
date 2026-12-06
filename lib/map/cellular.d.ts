import Map, { CreateCallback } from "./map.js";
interface Options {
    born: number[];
    survive: number[];
    topology: 4 | 6 | 8;
    /** Wrap the map horizontally: column 0 and column width-1 are neighbors. */
    wrapX: boolean | number;
    /** Aliases of wrapX */
    wrap: boolean | number;
    horizontalWrap: boolean | number;
    wrapAround: boolean | number;
    periodic: boolean | number;
    torus: boolean | number;
}
interface ConnectionCallback {
    (from: Point, to: Point): void;
}
declare type Point = [number, number];
declare type PointMap = {
    [key: string]: Point;
};
/**
 * @class Cellular automaton map generator
 * @augments ROT.Map
 * @param {int} [width=ROT.DEFAULT_WIDTH]
 * @param {int} [height=ROT.DEFAULT_HEIGHT]
 * @param {object} [options] Options
 * @param {int[]} [options.born] List of neighbor counts for a new cell to be born in empty space
 * @param {int[]} [options.survive] List of neighbor counts for an existing  cell to survive
 * @param {int} [options.topology] Topology 4 or 6 or 8
 * @param {boolean} [options.wrapX] Wrap the map horizontally (east-west is a loop)
 */
export default class Cellular extends Map {
    _options: Options;
    _dirs: number[][];
    _map: number[][];
    _wrapX: boolean;
    constructor(width: number, height: number, options?: Partial<Options>);
    /**
     * Fill the map with random values
     * @param {float} probability Probability for a cell to become alive; 0 = all empty, 1 = all full
     */
    randomize(probability: number): this;
    /**
     * Change options.
     * @see ROT.Map.Cellular
     */
    setOptions(options: Partial<Options>): void;
    set(x: number, y: number, value: number): void;
    create(callback?: CreateCallback): void;
    _serviceCallback(callback: CreateCallback): void;
    /**
     * Get neighbor count at [i,j] in this._map
     */
    _getNeighbors(cx: number, cy: number): number;
    /**
     * Make sure every non-wall space is accessible.
     * @param {function} callback to call to display map when do
     * @param {int} value to consider empty space - defaults to 0
     * @param {function} callback to call when a new connection is made
     */
    connect(callback: CreateCallback, value: number, connectionCallback?: ConnectionCallback): void;
    /**
     * Find random points to connect. Search for the closest point in the larger space.
     * This is to minimize the length of the passage while maintaining good performance.
     */
    _getFromTo(connected: PointMap, notConnected: PointMap): Point[];
    _getClosest(point: Point, space: PointMap): Point;
    /**
     * Squared distance, honoring the horizontal wrap when enabled.
     */
    _distSq(a: Point, b: Point): number;
    /**
     * Shortest signed horizontal offset from x0 to x1 on the (possibly wrapped) axis.
     */
    _shortestDelta(x0: number, x1: number): number;
    _findConnected(connected: PointMap, notConnected: PointMap, stack: Point[], keepNotConnected: boolean, value: number): void;
    /**
     * Write a single tunnel cell, clamping the column into the map range.
     */
    _tunnelCell(x: number, y: number, value: number, connected: PointMap, notConnected: PointMap): void;
    _tunnelToConnected(to: Point, from: Point, connected: PointMap, notConnected: PointMap, value: number, connectionCallback?: ConnectionCallback): void;
    _tunnelToConnected6(to: Point, from: Point, connected: PointMap, notConnected: PointMap, value: number, connectionCallback?: ConnectionCallback): void;
    /**
     * Horizontal wrap variant of _tunnelToConnected: the horizontal leg takes the
     * shorter way around the map (possibly across the seam) and every written
     * cell is kept inside the map.
     */
    _tunnelToConnectedWrapped(to: Point, from: Point, connected: PointMap, notConnected: PointMap, value: number, connectionCallback?: ConnectionCallback): void;
    /**
     * Horizontal wrap variant of _tunnelToConnected6: walks a hex path along the
     * shorter horizontal direction, wrapping columns and keeping every dug cell
     * on the hex lattice and inside the map.
     */
    _tunnelToConnected6Wrapped(to: Point, from: Point, connected: PointMap, notConnected: PointMap, value: number, connectionCallback?: ConnectionCallback): void;
    _freeSpace(x: number, y: number, value: number): boolean;
    _pointKey(p: Point): string;
}
export {};
