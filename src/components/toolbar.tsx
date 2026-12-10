import type { Signal } from "@preact/signals";
import type { Vector2 } from "../math/vector2";
import { useTranslation } from "react-i18next";
import { Settings } from "./settings";

export function Toolbar({ pointerPosition }: { pointerPosition: Signal<Vector2> }) {
    const { t } = useTranslation();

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
            <select>
                <option>world1</option>
                <option>world2</option>
            </select>
            <Settings />
        </footer>
    );
}
