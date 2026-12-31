/** The ferry on a map: its way over the sea as a dashed line, and the boats on it. */
const LINE = "rgba(255, 255, 255, 0.8)";
const HULL = "#ffffff";
const EDGE = "#26303a";

/**
 * @param {CanvasRenderingContext2D} g
 * @param {{lines: [number, number][][], boats: {x: number, y: number, yaw: number}[]}} marks from ferryMarks.js
 * @param {(place: {x: number, y: number}) => {x: number, y: number}} project the map file's metres to the canvas
 * @param {number} px how many of the canvas's units one of the page's pixels has
 */
export function drawFerry(g, { lines, boats }, project, px = 1) {
  g.save();
  // There and back lie side by side: one line says it.
  for (const line of lines.slice(0, 1)) {
    g.beginPath();
    for (const [x, y] of line) {
      const at = project({ x, y });
      g.lineTo(at.x, at.y);
    }
    g.setLineDash([5 * px, 5 * px]);
    g.lineCap = "butt";
    g.lineJoin = "round";
    g.lineWidth = 1.75 * px;
    g.strokeStyle = LINE;
    g.stroke();
  }
  g.setLineDash([]);
  for (const boat of boats) {
    const at = project(boat);
    g.save();
    g.translate(at.x, at.y);
    g.rotate(-boat.yaw);
    g.scale(px, px);
    g.beginPath();
    g.moveTo(0, -9);
    g.quadraticCurveTo(4.5, -4, 4, 7);
    g.lineTo(-4, 7);
    g.quadraticCurveTo(-4.5, -4, 0, -9);
    g.closePath();
    g.fillStyle = HULL;
    g.fill();
    g.lineWidth = 1.5;
    g.strokeStyle = EDGE;
    g.stroke();
    g.restore();
  }
  g.restore();
}
