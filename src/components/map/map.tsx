import { useContext, useEffect, useRef } from "preact/hooks";
import { MapRenderer } from "./map-renderer.ts";
import { MapServiceContext } from "../../map-service/map-service-context";
import type { Signal } from "@preact/signals";
import type { Vector2 } from "../../math/vector2.ts";
import "./map.css";
import { effectiveTheme } from "../../theme";

export function Map({ pointerPosition, world }: { pointerPosition: Signal<Vector2>; world: Signal<string> }) {
    return (
        <div class="mapContainer">
            <MapCanvas pointerPosition={pointerPosition} world={world} />
        </div>
    );
}

export function MapCanvas({ pointerPosition, world }: { pointerPosition: Signal<Vector2>; world: Signal<string> }) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const mapRendererRef = useRef<MapRenderer | null>(null);
    const mapService = useContext(MapServiceContext);
    const currentTheme = effectiveTheme.value;
    const currentWorld = world.value;

    useEffect(() => {
        if (!canvasRef.current) {
            return;
        }

        const renderer = new MapRenderer(canvasRef.current, mapService, world.value, (position) => {
            pointerPosition.value = position;
        });
        mapRendererRef.current = renderer;

        return () => {
            mapRendererRef.current = null;
            renderer.dispose();
        };
    }, [mapService, pointerPosition, world]);

    useEffect(() => {
        mapRendererRef.current?.setWorld(currentWorld);
    }, [currentWorld]);

    useEffect(() => {
        mapRendererRef.current?.refreshStyle();
    }, [currentTheme]);

    return (
        <canvas ref={canvasRef} class="mapCanvas">
            Canvas support is required.
        </canvas>
    );
}
