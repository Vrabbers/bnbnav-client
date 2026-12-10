import type { MapService } from "../../map-service/map-service.ts";
import { modulo } from "../../math/math-helpers.ts";
import { effectiveTheme } from "../../theme.ts";
import { rect, rectNormalize, rectTestIntersects, type Rectangle } from "../../math/rectangle";
import { type Vector2, vec2, vec2Ceil, vec2Div, vec2Floor, vec2Sub } from "../../math/vector2.ts";
import { MapRendererController } from "./map-renderer-controller.ts";
import { MapRendererModel, MIN_MAP_SCALE } from "./map-renderer-model.ts";
import { RenderBin } from "./render-bin.ts";

export const BASE_GRID_SIDE_LENGTH = 512;
const MAX_TILE_BITMAP_SIDE_PX = 2048;
const ZOOM_BITMAP_DEBOUNCE_MS = 150;

export class MapRenderer {
    private readonly state: MapRendererModel;
    private readonly controller: MapRendererController;
    private readonly canvas: HTMLCanvasElement;
    private readonly abortController: AbortController;

    private width: number;
    private height: number;
    private canvasResizeObserver: ResizeObserver;
    private grid: (RenderBin | null)[][] = [];
    private readonly gridSideLength = BASE_GRID_SIDE_LENGTH;
    private gridWidth = 0;
    private gridHeight = 0;
    private frameId: number | null = null;
    private zoomTimeout: number | undefined;
    private theme = "light";
    private dprQuery: MediaQueryList | null = null;
    private readonly onDprChange = () => {
        this.watchDpr();
        this.resizeCanvas();
    };

    constructor(
        canvas: HTMLCanvasElement,
        mapService: MapService,
        world: string,
        onPointerPositionChange: (pointerPosition: Vector2) => void,
    ) {
        this.abortController = new AbortController();
        this.canvas = canvas;
        this.width = canvas.clientWidth;
        this.height = canvas.clientHeight;
        this.state = new MapRendererModel(mapService, world);
        this.controller = new MapRendererController(
            canvas,
            this.state,
            this.update.bind(this),
            onPointerPositionChange,
        );
        this.controller.connect(this.abortController.signal);
        this.canvasResizeObserver = new ResizeObserver(this.resizeCanvas.bind(this));
        this.canvasResizeObserver.observe(this.canvas);
        this.watchDpr();
        this.refreshStyle();
        this.resizeCanvas();
    }

    dispose() {
        this.clearBins();
        this.canvasResizeObserver.disconnect();
        this.dprQuery?.removeEventListener("change", this.onDprChange);
        this.abortController.abort();
        window.clearTimeout(this.zoomTimeout);
        if (this.frameId !== null) {
            cancelAnimationFrame(this.frameId);
            this.frameId = null;
        }
    }

    private clearBins() {
        for (const row of this.grid) {
            for (const bin of row) {
                bin?.clearBuffer();
            }
        }
        this.grid = [];
        this.gridWidth = 0;
        this.gridHeight = 0;
    }

    setWorld(world: string) {
        if (this.state.world === world) {
            return;
        }
        this.state.world = world;
        this.clearBins();
        this.requestRender();
    }

    refreshStyle() {
        this.theme = effectiveTheme.value;
        for (const row of this.grid) {
            for (const bin of row) {
                bin?.clearBuffer();
            }
        }
        this.requestRender();
    }

    // Call after updating map data and its spatial index. For moves/removals,
    // include the old bounds as well as the new ones.
    invalidate(bounds: Rectangle) {
        const dirty = rectNormalize(bounds);
        for (const row of this.grid) {
            for (const bin of row) {
                if (bin && rectTestIntersects(bin.searchBounds, dirty)) {
                    bin.invalidate();
                }
            }
        }
        this.requestRender();
    }

    private watchDpr() {
        this.dprQuery?.removeEventListener("change", this.onDprChange);
        this.dprQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio.toString()}dppx)`);
        this.dprQuery.addEventListener("change", this.onDprChange);
    }

    private update(zoomChanged = false) {
        if (zoomChanged) {
            window.clearTimeout(this.zoomTimeout);
            this.zoomTimeout = window.setTimeout(() => {
                this.zoomTimeout = undefined;
                this.requestRender();
            }, ZOOM_BITMAP_DEBOUNCE_MS);
        }

        this.requestRender();
    }

    private resizeGrid() {
        const xBins = Math.max(2, Math.ceil(this.width / MIN_MAP_SCALE / this.gridSideLength) + 1) * 2;
        const yBins = Math.max(2, Math.ceil(this.height / MIN_MAP_SCALE / this.gridSideLength) + 1) * 2;
        if (this.gridWidth === xBins && this.gridHeight === yBins) {
            return;
        }

        const a: (RenderBin | null)[][] = [];
        for (let y = 0; y < yBins; y++) {
            a[y] = [];
            for (let x = 0; x < xBins; x++) {
                a[y][x] = null;
            }
        }
        for (const row of this.grid) {
            for (const bin of row) {
                if (!bin) {
                    continue;
                }
                const x = modulo(bin.xIndex, xBins);
                const y = modulo(bin.yIndex, yBins);
                a[y][x]?.clearBuffer();
                a[y][x] = bin;
            }
        }
        this.grid = a;
        this.gridHeight = yBins;
        this.gridWidth = xBins;
    }

    private renderMap(ctx: CanvasRenderingContext2D) {
        ctx.save();
        ctx.textBaseline = "top";
        ctx.font = `${(16 / this.state.scale).toString()}px sans-serif`;
        ctx.transform(...this.state.transform);

        const topLeft = this.state.toWorld(vec2(0, 0));
        const bottomRight = this.state.toWorld(vec2(this.width, this.height));
        const view = rect(topLeft.x, topLeft.y, bottomRight.x, bottomRight.y);
        const pixelSide = Math.ceil(this.gridSideLength * this.state.scale * window.devicePixelRatio);
        const zooming = this.zoomTimeout !== undefined;
        let bitmapSize = pixelSide <= MAX_TILE_BITMAP_SIDE_PX ? pixelSide : null;
        // Newly visible tiles can get a small bitmap to reuse until zoom settles.
        if (zooming && bitmapSize !== null) {
            bitmapSize = Math.min(bitmapSize, this.gridSideLength);
        }

        // Keep geometry cached, but release bitmaps for offscreen tiles and during direct drawing.
        for (const row of this.grid) {
            for (const bin of row) {
                if (bin?.buffer && ((!zooming && bitmapSize === null) || !rectTestIntersects(bin.bounds, view))) {
                    bin.clearBuffer();
                }
            }
        }

        const start = vec2Floor(vec2Div(topLeft, this.gridSideLength));
        const end = vec2Ceil(vec2Div(bottomRight, this.gridSideLength));
        const diff = vec2Sub(end, start);
        const modX = modulo(start.x, this.gridWidth);
        let y = modulo(start.y, this.gridHeight);
        for (let j = 0; j < diff.y; j++) {
            let x = modX;
            for (let i = 0; i < diff.x; i++) {
                let entry = this.grid[y][x];
                const xIndex = start.x + i;
                const yIndex = start.y + j;
                if (entry?.xIndex !== xIndex || entry.yIndex !== yIndex || entry.length !== this.gridSideLength) {
                    entry?.clearBuffer();
                    entry = new RenderBin(xIndex, yIndex, this.gridSideLength);
                    this.grid[y][x] = entry;
                }
                entry.render(ctx, this.state.service, this.theme, bitmapSize, zooming, this.state);
                x = (x + 1) % this.gridWidth;
            }
            y = (y + 1) % this.gridHeight;
        }
        ctx.restore();
    }

    private resizeCanvas() {
        this.width = this.canvas.clientWidth;
        this.height = this.canvas.clientHeight;
        this.canvas.width = this.width * window.devicePixelRatio;
        this.canvas.height = this.height * window.devicePixelRatio;
        this.update();
    }
    private lastTime = NaN;
    private fpses = (() => {
        const val: number[] = [];
        for (let i = 0; i < 30; i++) {
            val.push(0);
        }
        return val;
    })();

    private fpsPos = 0;
    private renderCanvas(time: number) {
        console.time("rendertime");

        this.frameId = null;
        this.resizeGrid();
        const ctx = this.canvas.getContext("2d");

        if (ctx === null) {
            throw new Error("Unable to get 2D canvas context?");
        }

        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        ctx.scale(window.devicePixelRatio, window.devicePixelRatio);

        this.renderMap(ctx);
        ctx.resetTransform();
        const dt = time - this.lastTime;
        const fps = 1000 / dt;
        this.fpses[this.fpsPos] = fps;
        this.fpsPos++;
        if (this.fpsPos >= this.fpses.length) {
            this.fpsPos = 0;
        }
        const avg = this.fpses.reduce((a, b) => a + b) / this.fpses.length;
        console.log(`
            dt: ${dt.toString()} ms
            imm fps: ${fps.toString()}
            avg over ${this.fpses.length.toString()}: ${avg.toString()} fps`);
        this.lastTime = time;

        console.timeEnd("rendertime");
    }

    requestRender() {
        this.frameId ??= requestAnimationFrame(this.renderCanvas.bind(this));
    }
}
