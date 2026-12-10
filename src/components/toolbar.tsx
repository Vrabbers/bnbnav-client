import type { Signal } from "@preact/signals";
import type { Vector2 } from "../math/vector2";
import { useTranslation } from "react-i18next";
import { Settings } from "./settings";
import { useContext } from "preact/hooks";
import { MapServiceContext } from "../map-service/map-service-context";

export function Toolbar({ pointerPosition, world }: { pointerPosition: Signal<Vector2>; world: Signal<string> }) {
    const { t } = useTranslation();
    const mapService = useContext(MapServiceContext);

    return (
        <footer class="toolbar">
            <output class="coordinates">
                {t("COORDINATES", {
                    x: pointerPosition.value.x,
                    z: pointerPosition.value.y,
                    maximumFractionDigits: 2,
                    useGrouping: "min2",
                })}
            </output>
            <select
                aria-label={t("WORLD")}
                value={world.value}
                disabled={mapService.worlds.size === 0}
                onChange={(event) => {
                    world.value = event.currentTarget.value;
                }}
            >
                {[...mapService.worlds].map((name) => (
                    <option key={name} value={name}>
                        {name}
                    </option>
                ))}
            </select>
            <Settings />
        </footer>
    );
}
