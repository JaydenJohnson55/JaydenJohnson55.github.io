// What the tutor can do on the shared page. The AI says where things are and
// which equation to graph; math.js works out every plotted point.
import { calibrate, curvePoints, graphSteps, parseEquation } from './math.js';
import { checkParts, PARTS_SCHEMA } from './model.js';
import { snapToLine } from './image.js';

const num = (description) => ({ type: 'number', description });
const object = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const axisMark = object({ px: num('Pixel position in the latest page image: x for the x-axis, y for the y-axis.'), value: num('The number the axis shows there.') });

export const TOOLS = [
  { type: 'code_execution_20260521', name: 'code_execution' }, // runs on Anthropic's servers, not here
  { type: 'web_search_20260318', name: 'web_search', max_uses: 4 },
  {
    name: 'draw_graph',
    strict: true,
    description:
      "Graph a line or an up-or-down parabola on the axes the student is looking at. Exact points are computed for you. Call it with reveal 'next' to draw one step at a time while you teach it, or 'all' to draw the rest at once. The result gives the steps drawn so far. Needs a visible set of axes; for other curves, explain in words instead.",
    input_schema: object({
      equation: { type: 'string', description: 'For example "y = -2x + 3" or "y = (x-1)^2 - 4". Use the same text on later calls to continue the same graph.' },
      reveal: { type: 'string', enum: ['next', 'all'] },
      x_marks: { type: 'array', items: axisMark, description: 'Exactly two labelled values on the x-axis, as far apart as you can read clearly.' },
      y_marks: { type: 'array', items: axisMark, description: 'Exactly two labelled values on the y-axis, as far apart as you can read clearly.' },
      plot: object({ left: num('Left edge of the grid, in pixels.'), top: num('Top edge.'), right: num('Right edge.'), bottom: num('Bottom edge.') }),
    }),
  },
  {
    name: 'mark',
    strict: true,
    description:
      "Use your marker on the student's page: circle or underline something, point an arrow at it, or write a short line of work. Coordinates are pixels in the latest page image.",
    input_schema: object({
      shape: { type: 'string', enum: ['circle', 'underline', 'arrow', 'write'] },
      x1: num('circle: left edge. underline: left end. arrow: tail. write: left edge of the text.'),
      y1: num('circle: top edge. underline: the line. arrow: tail. write: baseline of the first line.'),
      x2: num('circle: right edge. underline: right end. arrow: tip. write: same as x1.'),
      y2: num('circle: bottom edge. underline: same as y1. arrow: tip. write: same as y1.'),
      text: { type: 'string', description: 'Only for write, otherwise empty. Keep it in blank space, one step per line.' },
    }),
  },
  {
    name: 'show_model',
    strict: true,
    description:
      'Show the student a labelled 3D model beside the chat that they can turn and zoom. Use it whenever seeing something in 3D would help: forces on an object, a molecule, a beam, a mechanism, a field, an orbit. For something too detailed to build from simple parts, such as an organ or an engine, use web_search to find an interactive 3D model on a trusted education site instead.',
    input_schema: object({ title: { type: 'string' }, parts: PARTS_SCHEMA }),
  },
  {
    name: 'save_note',
    strict: true,
    description:
      "Save a finished problem or idea to the student's notebook, which they can reread and print. A fresh picture of part of the page, with both of your marks on it, is saved with it.",
    input_schema: object({
      title: { type: 'string', description: 'Short, such as "Graphing a line from slope and intercept".' },
      subject: { type: 'string', description: 'Broad subject, such as Algebra, Organic chemistry or Python.' },
      idea: { type: 'string', description: 'The key idea or formula, and when to use it. One to three sentences.' },
      steps: { type: 'array', items: { type: 'string' }, description: 'How it was solved, one complete step each, with the actual numbers.' },
      struggle: { type: 'string', description: 'The specific thing this student got wrong or found hard, or empty.' },
      picture: object({ left: num('Part of the page to picture, in image pixels: the problem, its graph and the work. All four 0 for no picture.'), top: num('Top edge.'), right: num('Right edge.'), bottom: num('Bottom edge.') }),
    }),
  },
  {
    name: 'clear_marks',
    strict: true,
    description: "Erase everything drawn on the page, including the student's pen marks. Ask the student first.",
    input_schema: object({}),
  },
];

/**
 * Keeps track of graphs in progress. `send` passes a message to the page's
 * drawing layer; `saveNote` stores a note with a picture of an area (0 to 1).
 */
export function createTools(send, saveNote, showModel) {
  let graphs = new Map();
  let marks = 0;

  async function drawGraph(input, view) {
    const key = input.equation.replace(/\s+/g, '');
    let graph = graphs.get(key);
    if (!graph) {
      const f = parseEquation(input.equation);
      const { x_marks: x, y_marks: y, plot } = input;
      if (x.length !== 2 || y.length !== 2) throw new Error('Give exactly two marks per axis.');
      const sx = view.cssWidth / view.width;
      const sy = view.cssHeight / view.height;
      const full = view.pixels.width / view.width; // the original capture is sharper than what the AI saw
      const box = Object.fromEntries(Object.entries(plot).map(([k, v]) => [k, v * full]));
      const settle = (axis, list) => {
        const radius = Math.min(7 * full, Math.abs(list[0].px - list[1].px) * full * 0.05);
        return list.map((m) => [(snapToLine(view.pixels, axis, m.px * full, radius, box) / full) * (axis === 'x' ? sx : sy), m.value]);
      };
      const cal = calibrate({ x: settle('x', x), y: settle('y', y) });
      const clip = { left: plot.left * sx, right: plot.right * sx, top: plot.top * sy, bottom: plot.bottom * sy };
      if (!cal || !(clip.right - clip.left > 20) || !(clip.bottom - clip.top > 20)) {
        throw new Error("Those axis marks don't describe a normal graph. Look at the image again, or ask the student to zoom in.");
      }
      const visible = cal.viewOf(clip);
      graph = { f, cal, clip, visible, steps: graphSteps(f, visible), shown: 0, id: `graph-${++marks}` };
      graphs.set(key, graph);
    }
    if (graph.shown === graph.steps.length) return 'This graph is already fully drawn.';
    const until = input.reveal === 'all' ? graph.steps.length : graph.shown + 1;
    const now = graph.steps.slice(graph.shown, until);
    const px = ([a, b]) => graph.cal.toPx(a, b);
    const shapes = now.flatMap((s) => s.shapes).flatMap((d) => {
      if (d.type === 'point') { const [a, b] = px([d.x, d.y]); return [{ type: 'point', x: a, y: b, label: d.label }]; }
      if (d.type === 'segment') return [{ type: 'path', dashed: true, points: [px(d.from), px(d.to)] }];
      const points = curvePoints(d.f, graph.visible).map(px);
      return points.length ? [{ type: 'path', points }] : [];
    });
    const { clip } = graph;
    await send({ type: 'draw', id: graph.id, at: [(clip.left + clip.right) / 2, (clip.top + clip.bottom) / 2], clip, shapes });
    graph.shown = until;
    const left = graph.steps.length - until;
    return `Drawn: ${now.map((s) => s.text).join(' ')} ${left ? `${left} step${left > 1 ? 's' : ''} left.` : 'The graph is finished.'}`;
  }

  async function mark(input, view) {
    const sx = view.cssWidth / view.width;
    const sy = view.cssHeight / view.height;
    const [x1, y1, x2, y2] = [input.x1 * sx, input.y1 * sy, input.x2 * sx, input.y2 * sy];
    const onPage = (x, y) => x >= 0 && y >= 0 && x <= view.cssWidth && y <= view.cssHeight;
    if (!onPage(x1, y1) || !onPage(x2, y2)) throw new Error('That spot is outside the page image.');
    const shape = {
      circle: () => ({ type: 'ellipse', cx: (x1 + x2) / 2, cy: (y1 + y2) / 2, rx: Math.abs(x2 - x1) / 2 + 6, ry: Math.abs(y2 - y1) / 2 + 6 }),
      underline: () => ({ type: 'path', points: [[x1, y1 + 3], [x2, y1 + 3]] }),
      arrow: () => ({ type: 'arrow', points: [[x1, y1], [x2, y2]] }),
      write: () => ({ type: 'text', x: x1, y: y1, text: input.text.slice(0, 400) }),
    }[input.shape]();
    // An arrow belongs to what it points at; everything else to its middle.
    const at = input.shape === 'arrow' ? [x2, y2] : [(x1 + x2) / 2, (y1 + y2) / 2];
    await send({ type: 'draw', id: `mark-${++marks}`, at, shapes: [shape] });
    return 'Done.';
  }

  return {
    reset() { graphs = new Map(); },
    async run(name, input, view) {
      if (name === 'clear_marks') {
        await send({ type: 'clear' });
        graphs = new Map();
        return 'Cleared.';
      }
      if (name === 'show_model') {
        const parts = checkParts(input.parts);
        if (!parts.length) throw new Error('None of those parts could be drawn. Check at, to and radius.');
        showModel(input.title, parts);
        return `Shown with ${parts.length} of ${input.parts.length} parts.`;
      }
      if (name === 'save_note') {
        const { picture: p, ...note } = input;
        const area = view && p.right - p.left > 20 && p.bottom - p.top > 20
          ? { left: p.left / view.width, top: p.top / view.height, right: p.right / view.width, bottom: p.bottom / view.height }
          : null;
        await saveNote(note, area);
        return 'Saved to the notebook.';
      }
      if (!view) throw new Error("You can't see the student's page right now, so you can't draw on it.");
      if (name === 'draw_graph') return drawGraph(input, view);
      if (name === 'mark') return mark(input, view);
      throw new Error(`There is no tool called ${name}.`);
    },
  };
}
