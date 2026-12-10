import { rect, rectNormalize } from "../math/rectangle";
import type { JsonMapData } from "./map-json-data";
import { MapTree } from "./map-tree";

export type MapNodeId = string;
export type EdgeId = string;
export type RoadId = string;
export type RoadType = string;

const BASE_URL = "https://bnbnav.aircs.racing/";
const WS_URL = new URL("/ws", BASE_URL);
const DATA_URL = new URL("/api/data", BASE_URL);

export interface MapNode {
    id: MapNodeId;
    x: number;
    y: number;
    z: number;
    world: string;
    adjacent: EdgeId[];
}

export interface Edge {
    id: EdgeId;
    node1: MapNodeId;
    node2: MapNodeId;
    road: RoadId;
}

export interface Road {
    id: RoadId;
    name: string;
    type: RoadType;
}

export class MapService {
    nodes = new Map<MapNodeId, MapNode>();
    edges = new Map<EdgeId, Edge>();
    roads = new Map<RoadId, Road>();
    worlds = new Set<string>();
    edgeTree: MapTree<EdgeId>;
    ws: WebSocket;

    private constructor(jsonData: JsonMapData, ws: WebSocket) {
        for (const [id, road] of Object.entries(jsonData.roads)) {
            this.roads.set(id, { id: id, ...road });
        }
        for (const [id, node] of Object.entries(jsonData.nodes)) {
            this.nodes.set(id, { id: id, adjacent: [], ...node });
            this.worlds.add(node.world);
        }
        const edges = [];
        for (const [id, edge] of Object.entries(jsonData.edges)) {
            this.edges.set(id, { id: id, ...edge });
            const n1 = this.nodes.get(edge.node1)!;
            const n2 = this.nodes.get(edge.node2)!;
            this.nodes.get(edge.node1)!.adjacent.push(id);
            edges.push({
                entry: id,
                bound: rectNormalize(rect(n1.x, n1.z, n2.x, n2.z)),
            });
        }
        this.edgeTree = MapTree.fromItems(edges);
        this.ws = ws;
    }

    static async connect(
        setErrorCallback: (e: unknown) => void,
        setConnectionStateCallback: (m: "CONNECTING" | "DOWNLOADING" | "WORKING") => void,
        signal: AbortSignal,
    ): Promise<MapService> {
        signal.throwIfAborted();
        setConnectionStateCallback("CONNECTING");
        const ws = new WebSocket(WS_URL);
        return new Promise((resolve, reject) => {
            signal.addEventListener(
                "abort",
                () => {
                    ws.close();
                    reject(new DOMException("Map connection aborted", "AbortError"));
                },
                { once: true },
            );

            const onConnectionError = (event: Event) => {
                reject(new Error("WebSocket connection failed", { cause: event }));
            };
            ws.addEventListener("error", onConnectionError, { signal });

            ws.addEventListener(
                "open",
                () => {
                    console.log("WS connected");
                    setConnectionStateCallback("DOWNLOADING");
                    void fetch(DATA_URL, { signal })
                        .then((response) => response.json() as Promise<JsonMapData>)
                        .then(async (json) => {
                            signal.throwIfAborted();
                            setConnectionStateCallback("WORKING");
                            await new Promise((ready) => setTimeout(ready, 0));
                            signal.throwIfAborted();

                            const service = new MapService(json, ws);
                            ws.removeEventListener("error", onConnectionError);
                            ws.addEventListener("error", setErrorCallback, { signal });
                            return service;
                        })
                        .then(resolve, reject);
                },
                { once: true, signal },
            );
        });
    }
}
