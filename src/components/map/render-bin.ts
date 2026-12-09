import type { MapNodeId, MapService, RoadId } from "../../map-service/map-service";
import { rect, rectExpand, type Rectangle } from "../../math/rectangle";

export const ROAD_WIDTH = 5;

export class RenderBin {
    isValid = false;
    isEmpty = true;
    buffer: ImageBitmap | null = null;
    private geometry: Path2D | null = null;
    private rasterSize = 0;
    private roadColor = "";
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

    private buildGeometry(ms: MapService) {
        this.invalidate();
        const path = new Path2D();
        const roads = new Map<RoadId, Map<MapNodeId, Set<MapNodeId>>>();

        for (const { entry } of ms.edgeTree.search(this.searchBounds)) {
            const edge = ms.edges.get(entry)!;
            let neighbors = roads.get(edge.road);

            if (!neighbors) {
                neighbors = new Map();
                roads.set(edge.road, neighbors);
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
        
        for (const neighbors of roads.values()) {
            const degrees = new Map([...neighbors].map(([id, next]) => [id, next.size]));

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
        this.geometry = path;
        this.isValid = true;
    }

    renderToBuffer(ms: MapService, roadColor: string, pixelsPerWorldUnit: number) {
        if (!this.isValid) {
            this.buildGeometry(ms);
        }
        
        if (this.isEmpty) {
            return;
        }

        const size = Math.ceil(this.length * pixelsPerWorldUnit);
        if (this.buffer && this.rasterSize === size && this.roadColor === roadColor) {
            return;
        }

        this.clearBuffer();
        const canvas = new OffscreenCanvas(size, size);
        const ctx = canvas.getContext("2d")!;
        ctx.scale(size / this.length, size / this.length);
        ctx.translate(-this.bounds.left, -this.bounds.top);
        ctx.lineWidth = ROAD_WIDTH;
        ctx.lineCap = "butt";
        ctx.lineJoin = "miter";
        ctx.miterLimit = Math.SQRT2;
        ctx.strokeStyle = roadColor;
        ctx.stroke(this.geometry!);
        ctx.lineWidth = ROAD_WIDTH - 1;
        ctx.lineCap = "butt";
        ctx.lineJoin = "miter";
        ctx.miterLimit = Math.SQRT2;
        ctx.strokeStyle = 'white';
        ctx.stroke(this.geometry!);
        this.buffer = canvas.transferToImageBitmap();
        this.rasterSize = size;
        this.roadColor = roadColor;
    }
}
