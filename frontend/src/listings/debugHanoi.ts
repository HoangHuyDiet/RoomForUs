import type { StyleSpecification } from '@maplibre/maplibre-react-native';

// OpenFreeMap / OpenMapTiles / OpenStreetMap (ODbL), source and bounds in README.
// One real vector tile for a reproducible test without a network connection.
export const localStyle: StyleSpecification = {
  version: 8,
  sources: {
    hanoi: {
      type: 'vector', tiles: ['asset://room-map/{z}/{x}/{y}.pbf'],
      minzoom: 12, maxzoom: 12, bounds: [105.733, 20.962, 105.820, 21.043],
    },
  },
  layers: [
    { id: 'land', type: 'background', paint: { 'background-color': '#f3f1e9' } },
    { id: 'green', type: 'fill', source: 'hanoi', 'source-layer': 'landcover', paint: { 'fill-color': '#cce5ca' } },
    { id: 'park', type: 'fill', source: 'hanoi', 'source-layer': 'park', paint: { 'fill-color': '#b9dfbf' } },
    { id: 'water', type: 'fill', source: 'hanoi', 'source-layer': 'water', paint: { 'fill-color': '#9dd4eb' } },
    { id: 'rivers', type: 'line', source: 'hanoi', 'source-layer': 'waterway', paint: { 'line-color': '#9dd4eb', 'line-width': 3 } },
    { id: 'edges', type: 'line', source: 'hanoi', 'source-layer': 'transportation', paint: { 'line-color': '#cfcac0', 'line-width': 4 } },
    { id: 'streets', type: 'line', source: 'hanoi', 'source-layer': 'transportation', paint: { 'line-color': '#ffffff', 'line-width': 2.5 } },
    { id: 'main', type: 'line', source: 'hanoi', 'source-layer': 'transportation',
      filter: ['in', 'class', 'primary', 'trunk', 'motorway'], paint: { 'line-color': '#efbf68', 'line-width': 5 } },
  ],
};
