import { useSignal } from "@preact/signals";
import { useContext } from "preact/hooks";
import { Map } from "./components/map/map";
import { Toolbar } from "./components/toolbar";
import { vec2 } from "./math/vector2";
import { MapServiceContext } from "./map-service/map-service-context";

export default function MapScreen() {
    const mapService = useContext(MapServiceContext);
    const pointerPosition = useSignal(vec2(0, 0));
    const world = useSignal(mapService.worlds.values().next().value ?? "");

    return (
        <div class="app">
            <Map pointerPosition={pointerPosition} world={world} />
            <Toolbar pointerPosition={pointerPosition} world={world} />
        </div>
    );
}
