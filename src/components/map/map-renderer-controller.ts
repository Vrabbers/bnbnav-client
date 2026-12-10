import { type Vector2, vec2, vec2Add, vec2Div, vec2Sub } from "../../math/vector2";
import type { MapRendererModel } from "./map-renderer-model";

export class MapRendererController {
    private readonly canvas: HTMLCanvasElement;
    private readonly model: MapRendererModel;
    private readonly update: (zoomChanged?: boolean) => void;
    private readonly onPointerPositionChange: (pointerPosition: Vector2) => void;

    private panning = false;
    private panFirstMouse: Vector2 = vec2(0, 0);
    private panFirstPan: Vector2 = vec2(0, 0);

    private pinching = false;

    private initialDistance = 0;
    private lastScale = 1;
    private pinchCenter = vec2(0, 0);

    constructor(
        canvas: HTMLCanvasElement,
        state: MapRendererModel,
        update: (zoomChanged?: boolean) => void,
        onPointerPositionChange: (pointerPosition: Vector2) => void,
    ) {
        this.canvas = canvas;
        this.model = state;
        this.update = update;
        this.onPointerPositionChange = onPointerPositionChange;
    }

    connect(signal: AbortSignal) {
        this.canvas.addEventListener("mousedown", this.mouseDown.bind(this), { signal });
        this.canvas.addEventListener("mouseup", this.mouseUp.bind(this), { signal });
        this.canvas.addEventListener("mousemove", this.mouseMove.bind(this), { signal });
        this.canvas.addEventListener("mouseout", this.mouseUp.bind(this), { signal });
        this.canvas.addEventListener("wheel", this.wheel.bind(this), {
            passive: false,
            signal,
        });
        this.canvas.addEventListener("touchstart", this.touchStart.bind(this), { passive: false, signal });
        this.canvas.addEventListener("touchmove", this.touchMove.bind(this), { passive: false, signal });
        this.canvas.addEventListener("touchend", this.touchStart.bind(this), { passive: false, signal });
        this.canvas.addEventListener("touchcancel", this.touchCancel.bind(this), { signal });
    }

    private updatePan(delta: Vector2) {
        const scaledDelta = vec2Div(delta, this.model.scale);
        this.model.pan = vec2Add(this.panFirstPan, scaledDelta);
        this.model.updateMatrices();
        this.update();
    }

    private mouseDown(evt: MouseEvent) {
        if (evt.button === 0) {
            this.panning = true;
            this.panFirstMouse = vec2(evt.x, evt.y);
            this.panFirstPan = this.model.pan;
        }
    }

    private mouseUp(_evt: MouseEvent) {
        if (this.panning) {
            this.panning = false;
        }
    }

    private mouseMove(evt: MouseEvent) {
        if (this.panning) {
            const delta = vec2Sub(vec2(evt.x, evt.y), this.panFirstMouse);
            this.updatePan(delta);
        }

        const { left, top } = this.canvas.getBoundingClientRect();
        const pointerPosition = this.model.toWorld(vec2(evt.clientX - left, evt.clientY - top));
        this.onPointerPositionChange(pointerPosition);
    }

    private wheel(evt: WheelEvent) {
        evt.preventDefault();

        const { left, top } = this.canvas.getBoundingClientRect();
        const mousePos = vec2(evt.clientX - left, evt.clientY - top);
        const previousScale = this.model.scale;
        const zoomFactor = (-evt.deltaY * previousScale) / (evt.ctrlKey ? 100 : 1000);
        const newScale = previousScale + zoomFactor;

        this.model.zoomAt(mousePos, newScale);
        this.update(this.model.scale !== previousScale);
    }

    private touchStart(e: TouchEvent) {
        e.preventDefault();
        this.panning = false;
        this.pinching = false;
        const { left, top } = this.canvas.getBoundingClientRect();

        if (e.touches.length === 1) {
            this.panning = true;
            const touch = e.touches[0];
            this.panFirstMouse = vec2(touch.clientX, touch.clientY);
            this.panFirstPan = this.model.pan;
            this.onPointerPositionChange(this.model.toWorld(vec2(touch.clientX - left, touch.clientY - top)));
        } else if (e.touches.length === 2) {
            this.pinching = true;
            this.initialDistance = fingerDistance(e.touches);
            this.lastScale = this.model.scale;
            this.pinchCenter = getCenter(e.touches, left, top);
            this.onPointerPositionChange(this.model.toWorld(this.pinchCenter));
        }
    }

    private touchMove(e: TouchEvent) {
        e.preventDefault();

        if (this.panning && e.touches.length === 1) {
            const touch = e.touches[0];
            const delta = vec2Sub(vec2(touch.clientX, touch.clientY), this.panFirstMouse);
            this.updatePan(delta);
            const { left, top } = this.canvas.getBoundingClientRect();
            this.onPointerPositionChange(this.model.toWorld(vec2(touch.clientX - left, touch.clientY - top)));
        } else if (this.pinching && e.touches.length === 2 && this.initialDistance > 0) {
            const distance = fingerDistance(e.touches);
            const zoom = distance / this.initialDistance;
            const previousScale = this.model.scale;
            this.model.zoomAt(this.pinchCenter, this.lastScale * zoom);
            const { left, top } = this.canvas.getBoundingClientRect();
            const center = getCenter(e.touches, left, top);
            const delta = vec2Div(vec2Sub(center, this.pinchCenter), this.model.scale);
            this.model.pan = vec2Add(this.model.pan, delta);
            this.model.updateMatrices();
            this.pinchCenter = center;
            this.update(this.model.scale !== previousScale);
            this.onPointerPositionChange(this.model.toWorld(center));
        } else {
            this.touchStart(e);
        }
    }

    private touchCancel() {
        this.panning = false;
        this.pinching = false;
    }
}

function fingerDistance(touches: TouchList): number {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.sqrt(dx * dx + dy * dy);
}

function getCenter(touches: TouchList, left: number, top: number): Vector2 {
    const x = (touches[0].clientX + touches[1].clientX) / 2 - left;
    const y = (touches[0].clientY + touches[1].clientY) / 2 - top;
    return vec2(x, y);
}
