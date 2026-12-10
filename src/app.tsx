import { useEffect, useErrorBoundary, useState } from "preact/hooks";
import { MapService } from "./map-service/map-service.ts";
import { MapServiceContext } from "./map-service/map-service-context.ts";
import "./app.css";
import logo from "./assets/logo.svg";
import { useTranslation } from "react-i18next";
import MapScreen from "./map-screen.tsx";

export default function App() {
    const { t } = useTranslation();
    const [mapService, setMapService] = useState<MapService | null>(null);
    const [error, setError] = useState<unknown>(null);
    const [connectionStateMessage, setConnectionStateMessage] = useState("CONNECTING");

    useErrorBoundary((e) => {
        setError(e);
    });

    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        window.addEventListener("error", setError, { signal });

        MapService.connect(setError, setConnectionStateMessage, signal).then(
            (service) => {
                if (!signal.aborted) {
                    setMapService(service);
                }
            },
            (e: unknown) => {
                if (signal.aborted) {
                    return;
                }
                controller.abort();
                console.error("Error connecting to MapService: ", e);
                setError(e);
            },
        );

        return () => {
            controller.abort();
        };
    }, []);

    if (error !== null) {
        return (
            <div class="app info">
                {t("PAGE_ERROR")}
                <button
                    onClick={() => {
                        location.reload();
                    }}
                >
                    {t("PAGE_RELOAD")}
                </button>
            </div>
        );
    } else if (mapService !== null) {
        return (
            <MapServiceContext value={mapService}>
                <MapScreen />
            </MapServiceContext>
        );
    } else {
        return (
            <div class="app info">
                <img width="150" src={logo} alt="bnbnav logo" />
                <progress aria-labelledby="loading-status" />
                <p id="loading-status" role="status">
                    {t("LOADING_" + connectionStateMessage)}
                </p>
            </div>
        );
    }
}
