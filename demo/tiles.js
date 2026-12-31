// The test page can't load street maps from outside, so country outlines are drawn here instead.
import world from "world-atlas/countries-50m.json";
import { feature } from "topojson-client";
let shapes;
export function tile(z, x, y) {
  shapes ??= feature(world, world.objects.countries).features.flatMap((f) => (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates));
  const c = document.createElement("canvas"), g = c.getContext("2d"), n = 256 * 2 ** z;
  c.width = c.height = 256;
  g.fillStyle = "#cfe3f1"; g.fillRect(0, 0, 256, 256);
  g.fillStyle = "#f6f4ee"; g.strokeStyle = "#b3b9c4"; g.lineWidth = 1;
  for (const rings of shapes) {
    g.beginPath();
    for (const ring of rings) ring.forEach(([lon, lat], i) => {
      const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180), px = ((lon + 180) / 360) * n - x * 256, py = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n - y * 256;
      if (i) g.lineTo(px, py); else g.moveTo(px, py);
    });
    g.fill("evenodd"); g.stroke();
  }
  return c.toDataURL();
}
