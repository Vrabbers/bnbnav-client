import type { MapNodeId, MapService, RoadType } from "../../map-service/map-service";
import { rect, rectExpand, type Rectangle } from "../../math/rectangle";
import { vec2, vec2Add, vec2Ceil, vec2Floor, vec2Length, vec2Sub } from "../../math/vector2";
import type { MapRendererModel } from "./map-renderer-model";

export const ROAD_WIDTH = 5;

const roadTypesOrder = [
    "unknown",
    "duong-warp",
    "private",
    "footpath",
    "local",
    "roundabout",
    "main",
    "motorway",
    "expressway",
    "highway",
];

const roadThemes = new Map<RoadType, [[string, string], [string, string], number]>([
    ["unknown", [["magenta", "black"], ["magenta", "white"], ROAD_WIDTH]],
    ["duong-warp", [["transparent", "transparent"], ["transparent", "transparent"], ROAD_WIDTH]],
    ["private", [["gray", "black"], ["gray", "white"], ROAD_WIDTH]],
    ["footpath", [["gray", "black"], ["gray", "white"], ROAD_WIDTH]],
    ["waterway", [["blue", "black"], ["blue", "white"], ROAD_WIDTH]],
    ["local", [["white", "black"], ["black", "white"], ROAD_WIDTH]],
    ["roundabout", [["white", "black"], ["black", "white"], ROAD_WIDTH]],
    ["main", [["yellow", "black"], ["yellow", "white"], ROAD_WIDTH]],
    ["motorway", [["red", "black"], ["red", "white"], ROAD_WIDTH]],
    ["expressway", [["green", "black"], ["green", "white"], ROAD_WIDTH]],
    ["highway", [["orange", "black"], ["orange", "white"], ROAD_WIDTH]],
]);

export class RenderBin {
    private isValid = false;
    private isEmpty = true;
    buffer: ImageBitmap | null = null;
    private geometry: Map<RoadType, Path2D> | null = null;
    private rasterSize = 0;
    private theme = "";
    readonly xIndex: number;
    readonly yIndex: number;
    readonly length: number;

    constructor(xIndex: number, yIndex: number, length: number) {
        this.xIndex = xIndex;
        this.yIndex = yIndex;
        this.length = length;
    }

    get bounds(): Rectangle {
        const x = this.xIndex * this.length;
        const y = this.yIndex * this.length;
        return rect(x, y, x + this.length, y + this.length);
    }

    // Round caps and joins extend at most half the world-space stroke width.
    get searchBounds(): Rectangle {
        return rectExpand(this.bounds, ROAD_WIDTH / 2);
    }

    invalidate() {
        this.isValid = false;
        this.geometry = null;
        this.isEmpty = true;
        this.clearBuffer();
    }

    clearBuffer() {
        this.buffer?.close();
        this.buffer = null;
        this.rasterSize = 0;
    }

    private buildGeometry(ms: MapService, world: string) {
        this.invalidate();
        const paths = new Map<RoadType, Path2D>();
        const roads = new Map<RoadType, Map<MapNodeId, Set<MapNodeId>>>();

        for (const { entry } of ms.edgeTree.search(this.searchBounds)) {
            const edge = ms.edges.get(entry)!;
            const road = ms.roads.get(edge.road)!;
            const node1 = ms.nodes.get(edge.node1)!;
            const node2 = ms.nodes.get(edge.node2)!;

            if (road.type === "duong-warp" || node1.world !== world || node2.world !== world) {
                continue;
            }

            let neighbors = roads.get(road.type);

            if (!neighbors) {
                neighbors = new Map();
                roads.set(road.type, neighbors);
            }

            if (!neighbors.has(edge.node1)) {
                neighbors.set(edge.node1, new Set());
            }
            neighbors.get(edge.node1)!.add(edge.node2);

            if (!neighbors.has(edge.node2)) {
                neighbors.set(edge.node2, new Set());
            }
            neighbors.get(edge.node2)!.add(edge.node1);

            this.isEmpty = false;
        }

        for (const [originalType, neighbors] of roads.entries()) {
            const degrees = new Map([...neighbors].map(([id, next]) => [id, next.size]));
            const type = roadTypesOrder.includes(originalType) ? originalType : "unknown";

            let path = paths.get(type);
            if (path === undefined) {
                path = new Path2D();
                paths.set(type, path);
            }

            const trace = (start: MapNodeId, next: MapNodeId) => {
                const node = ms.nodes.get(start)!;
                path.moveTo(node.x, node.z);
                let current = start;

                while (true) {
                    neighbors.get(current)!.delete(next);
                    neighbors.get(next)!.delete(current);
                    const node = ms.nodes.get(next)!;
                    path.lineTo(node.x, node.z);
                    current = next;

                    if (current === start) {
                        path.closePath();
                        break;
                    }

                    if (degrees.get(current) !== 2 || neighbors.get(current)!.size === 0) {
                        break;
                    }
                    next = neighbors.get(current)!.values().next().value!;
                }
            };

            // Stop at junctions; then consume any remaining closed loops.
            for (const [id, next] of neighbors) {
                if (degrees.get(id) === 2) {
                    continue;
                }
                for (const other of next) {
                    trace(id, other);
                }
            }

            for (const [id, next] of neighbors) {
                for (const other of next) {
                    trace(id, other);
                }
            }
        }
        this.geometry = paths;
        this.isValid = true;
    }

    render(
        ctx: CanvasRenderingContext2D,
        ms: MapService,
        theme: string,
        bitmapSize: number | null,
        reuseBitmap: boolean,
        state: MapRendererModel,
    ) {
        if (!this.isValid) {
            this.buildGeometry(ms, state.world);
        }

        if (this.isEmpty) {
            return;
        }

        const bounds = this.bounds;

        const screenSpace = state.toScreen(vec2(bounds.left, bounds.top));
        const roundedScreenTopLeft = vec2Floor(screenSpace);
        const topLeft = state.toWorld(roundedScreenTopLeft);
        const screenSizeVec = state.toScreen(vec2(this.length, this.length));
        const screenRectBottomRight = vec2Add(screenSpace, screenSizeVec);
        const roundedScreenBottomRight = vec2Ceil(screenRectBottomRight);
        const lengthVec = vec2Sub(roundedScreenBottomRight, roundedScreenTopLeft);
        const length = vec2Length(state.toWorld(lengthVec)) * Math.SQRT1_2;
        let bitmap = reuseBitmap ? this.buffer : null;
        if (!bitmap && bitmapSize !== null) {
            bitmap = this.getBitmap(theme, bitmapSize);
        }

        if (bitmap) {
            ctx.drawImage(bitmap, topLeft.x, topLeft.y, length, length);
            return;
        }

        const clip = new Path2D();
        clip.rect(topLeft.x, topLeft.y, length, length);
        ctx.save();
        ctx.clip(clip);
        this.drawRoads(ctx, theme);
        ctx.restore();
    }

    private getBitmap(theme: string, size: number): ImageBitmap {
        if (this.buffer && this.rasterSize === size && this.theme === theme) {
            return this.buffer;
        }

        this.clearBuffer();
        const canvas = new OffscreenCanvas(size, size);
        const ctx = canvas.getContext("2d")!;
        ctx.scale(size / this.length, size / this.length);
        const { left, top } = this.bounds;
        ctx.translate(-left, -top);
        this.drawRoads(ctx, theme);

        this.buffer = canvas.transferToImageBitmap();
        this.rasterSize = size;
        this.theme = theme;
        return this.buffer;
    }

    private drawRoads(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, theme: string) {
        ctx.miterLimit = Math.SQRT2 + 0.0001;
        ctx.lineCap = "butt";
        ctx.lineJoin = "miter";

        for (const roadType of roadTypesOrder) {
            const [lightTheme, darkTheme, width] = roadThemes.get(roadType) ?? roadThemes.get("unknown")!;
            const [_, border] = theme === "dark" ? darkTheme : lightTheme;
            const geom = this.geometry!.get(roadType);
            if (geom === undefined) {
                continue;
            }
            ctx.lineWidth = width;
            ctx.strokeStyle = border;
            ctx.stroke(geom);
        }

        for (const roadType of roadTypesOrder) {
            const [lightTheme, darkTheme, width] = roadThemes.get(roadType) ?? roadThemes.get("unknown")!;
            const [fill, _] = theme === "dark" ? darkTheme : lightTheme;
            const geom = this.geometry!.get(roadType);
            if (geom === undefined) {
                continue;
            }
            ctx.lineWidth = width - 1.5;
            ctx.strokeStyle = fill;
            ctx.stroke(geom);
        }
    }
}
