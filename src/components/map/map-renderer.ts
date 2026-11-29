import type { MapService } from "../../map-service/map-service.ts";
import { modulo } from "../../math/math-helpers.ts";
import {
    type Vector2,
    vec2,
    vec2Ceil,
    vec2Div,
    vec2Floor,
    vec2Mul,
    vec2Sub,
    vec2ToString,
} from "../../math/vector2.ts";
import { MapRendererController } from "./map-renderer-controller.ts";
import { MapRendererModel } from "./map-renderer-model.ts";
import { RenderBin } from "./render-bin.ts";

export const BASE_GRID_SIDE_LENGTH = 512;

export class MapRenderer {
    private readonly state: MapRendererModel;
    private readonly controller: MapRendererController;
    private readonly canvas: HTMLCanvasElement;
    private readonly abortController: AbortController;
    private readonly onPositionChange: (center: Vector2) => void;

    private width: number;
    private height: number;
    private canvasResizeObserver: ResizeObserver;
    private grid: (RenderBin | null)[][] = [];
    private gridSideLength = BASE_GRID_SIDE_LENGTH;
    private gridWidth = 0;
    private gridHeight = 0;
    private frameId: number | null = null;
    private roadColor = "black";

    constructor(
        canvas: HTMLCanvasElement,
        mapService: MapService,
        onPositionChange: (center: Vector2) => void,
    ) {
        this.onPositionChange = onPositionChange;
        this.abortController = new AbortController();
        this.canvas = canvas;
        this.width = canvas.clientWidth;
        this.height = canvas.clientHeight;
        this.state = new MapRendererModel(mapService);
        this.controller = new MapRendererController(
            canvas,
            this.state,
            this.update.bind(this),
        );
        this.controller.connect(this.abortController.signal);
        this.canvasResizeObserver = new ResizeObserver(this.resizeCanvas.bind(this));
        this.canvasResizeObserver.observe(this.canvas);
        this.refreshStyle();
        this.resizeCanvas();
    }

    dispose() {
        this.clearBins();
        this.canvasResizeObserver.disconnect();
        this.abortController.abort();
        if (this.frameId !== null) {
            cancelAnimationFrame(this.frameId);
            this.frameId = null;
        }
    }

    private clearBins() {
        for (const row of this.grid) {
            for (const bin of row) {
                bin?.buffer?.close();
            }
        }
        this.grid = [];
    }

    refreshStyle() {
        const style = getComputedStyle(this.canvas);
        // Read a resolved CSS color; custom properties may still contain light-dark().
        this.roadColor = style.color;
        this.clearBins();
        this.requestRender();
    }

    private update() {
        const center = this.state.toWorld(vec2(this.width / 2, this.height / 2));
        this.requestRender();
        this.onPositionChange(center);
    }
    
    private resizeGrid() {
        const log2Scale = Math.ceil(Math.log2(this.state.scale));
        const newSideLength = BASE_GRID_SIDE_LENGTH * 2 ** -log2Scale;
        if (newSideLength != this.gridSideLength) {
            this.gridSideLength = newSideLength;
        }

        const xb = Math.ceil(
            this.width / this.state.scale / this.gridSideLength,
        );
        const yb = Math.ceil(
            this.height / this.state.scale / this.gridSideLength,
        );

        if (this.grid.length >= xb + 1 && this.grid[0].length >= yb + 1) {
            return;
        }

        const xBins = xb * 2;
        const yBins = yb * 2;
        const a: (RenderBin | null)[][] = [];
        for (let y = 0; y < yBins; y++) {
            a[y] = [];
            for (let x = 0; x < xBins; x++) {
                a[y][x] = null;
            }
        }
        this.clearBins();
        this.grid = a;
        this.gridHeight = yBins;
        this.gridWidth = xBins;
    }

    private renderMap(ctx: CanvasRenderingContext2D, dt: number) {
        ctx.save();
        ctx.textBaseline = "top";
        ctx.font = `${(16 / this.state.scale).toString()}px sans-serif`;
        ctx.transform(...this.state.transform);

        const topLeft = this.state.toWorld(vec2(0, 0));
        const bottomRight = this.state.toWorld(vec2(this.width, this.height));
        const start = vec2Floor(vec2Div(topLeft, this.gridSideLength));
        const end = vec2Ceil(vec2Div(bottomRight, this.gridSideLength));
        const diff = vec2Sub(end, start);
        const first = vec2Mul(start, this.gridSideLength);
        const modX = modulo(start.x, this.gridWidth);
        let y = modulo(start.y, this.gridHeight);
        for (let j = 0; j < diff.y; j++) {
            let x = modX;
            for (let i = 0; i < diff.x; i++) {
                let entry = this.grid[y][x];
                const xIndex = start.x + i;
                const yIndex = start.y + j;
                if (
                    entry?.xIndex !== xIndex ||
                    entry.yIndex !== yIndex ||
                    entry.length !== this.gridSideLength
                ) {
                    entry?.buffer?.close();
                    entry = new RenderBin(xIndex, yIndex, this.gridSideLength);
                    this.grid[y][x] = entry;
                    entry.renderToBuffer(this.state.service, this.roadColor);
                }

                if (!entry.isEmpty) {
                    ctx.fillStyle = this.roadColor;
                    ctx.fillText(
                        `[${(entry.xIndex * this.gridSideLength).toString()},${(entry.yIndex * this.gridSideLength).toString()}]`,
                        first.x + i * this.gridSideLength,
                        first.y + j * this.gridSideLength,
                    );

                    ctx.drawImage(
                        entry.buffer!,
                        first.x + i * this.gridSideLength,
                        first.y + j * this.gridSideLength,
                        this.gridSideLength,
                        this.gridSideLength,
                    );
                }
                x = (x + 1) % this.gridWidth;
            }
            y = (y + 1) % this.gridHeight;
        }

        const fps = 1000 / dt;
        ctx.restore();
        ctx.fillStyle = this.roadColor;
        ctx.fillText(
            `dt: ${dt.toString()} ms / fps: ${fps.toString()}`,
            24,
            24,
        );
        ctx.fillText(
            `${vec2ToString(this.state.pan)} / ${this.state.scale.toString()}`,
            24,
            48,
        );
    }

    fpses = [] as number[];

    private resizeCanvas() {
        this.width = this.canvas.clientWidth;
        this.height = this.canvas.clientHeight;
        this.canvas.width = this.width * window.devicePixelRatio;
        this.canvas.height = this.height * window.devicePixelRatio;
        this.update();
    }
    private lastTime = NaN;

    private renderCanvas(time: number) {
        this.frameId = null;
        this.resizeGrid();
        const ctx = this.canvas.getContext("2d");

        if (ctx === null) {
            throw new Error("Unable to get 2D canvas context?");
        }

        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        ctx.scale(window.devicePixelRatio, window.devicePixelRatio);

        this.renderMap(ctx, time - this.lastTime);

        ctx.resetTransform();
        this.lastTime = time;
    }

    requestRender() {
        this.frameId ??= requestAnimationFrame(this.renderCanvas.bind(this));
    }
}
