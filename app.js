const canvas = document.querySelector("#drawingCanvas");
const overlay = document.querySelector("#overlayCanvas");
const canvasFrame = document.querySelector("#canvasFrame");
const canvasShell = document.querySelector("#canvasShell");
const ctx = canvas.getContext("2d");
const overlayCtx = overlay.getContext("2d");

const formatBadge = document.querySelector("#formatBadge");
const statusLine = document.querySelector("#statusLine");
const sizeRange = document.querySelector("#sizeRange");
const sizeOutput = document.querySelector("#sizeOutput");
const textSizeRange = document.querySelector("#textSizeRange");
const textSizeOutput = document.querySelector("#textSizeOutput");
const colorPicker = document.querySelector("#colorPicker");
const fillShape = document.querySelector("#fillShape");
const rulerToggle = document.querySelector("#rulerToggle");
const formatSelect = document.querySelector("#formatSelect");
const textEditor = document.querySelector("#textEditor");
const textInput = document.querySelector("#textInput");
const applyTextBtn = document.querySelector("#applyTextBtn");
const cancelTextBtn = document.querySelector("#cancelTextBtn");

const formats = {
  a4: { label: "A4", width: 1240, height: 1754 },
  a4wide: { label: "A4 альбом", width: 1754, height: 1240 },
  square: { label: "Квадрат", width: 1400, height: 1400 },
  story: { label: "Story", width: 1080, height: 1920 },
  wide: { label: "16:9", width: 1600, height: 900 },
  telegram: { label: "Telegram", width: 1280, height: 720 }
};

const backgrounds = {
  white: { type: "solid", color: "#ffffff" },
  grid: { type: "grid", color: "#ffffff", line: "#d9e5ff", major: "#adc7ff" },
  dots: { type: "dots", color: "#f9fbff", dot: "#c7ceda" },
  paper: { type: "paper", color: "#fffaf2", line: "#ffd6d1" },
  night: { type: "solid", color: "#181818" },
  gradient: { type: "gradient", colors: ["#fff176", "#ff6f61", "#4ddfc0", "#5b8cff"] },
  transparent: { type: "transparent" }
};

const toolNames = {
  brush: "Кисть",
  eraser: "Резинка",
  text: "Текст",
  arrow: "Стрелка",
  ruler: "Линейка",
  shape: "Фигура"
};

const state = {
  actions: [],
  redo: [],
  tool: "brush",
  shape: "rect",
  color: "#181818",
  size: 12,
  textSize: 56,
  fillShape: false,
  background: "white",
  format: "a4",
  showRuler: true,
  isDrawing: false,
  current: null,
  editorPoint: null,
  lastSpark: 0
};

const contentCanvas = document.createElement("canvas");
const exportCanvas = document.createElement("canvas");

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function midpoint(a, b) {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2
  };
}

function getPoint(event) {
  const rect = overlay.getBoundingClientRect();
  return {
    x: clamp(((event.clientX - rect.left) / rect.width) * canvas.width, 0, canvas.width),
    y: clamp(((event.clientY - rect.top) / rect.height) * canvas.height, 0, canvas.height),
    pressure: event.pressure || 1
  };
}

function fitCanvasToShell() {
  const shellRect = canvasShell.getBoundingClientRect();
  const maxWidth = Math.max(280, shellRect.width - 28);
  const maxHeight = Math.max(360, shellRect.height - 28);
  const ratio = canvas.width / canvas.height;

  let width = maxWidth;
  let height = width / ratio;

  if (height > maxHeight) {
    height = maxHeight;
    width = height * ratio;
  }

  canvasFrame.style.width = `${Math.floor(width)}px`;
  canvasFrame.style.height = `${Math.floor(height)}px`;

  if (!textEditor.hidden && state.editorPoint) {
    positionTextEditor(state.editorPoint);
  }
}

function setCanvasSize(width, height, scaleExisting = false) {
  const previous = {
    width: canvas.width || width,
    height: canvas.height || height
  };

  if (scaleExisting && state.actions.length) {
    scaleActions(width / previous.width, height / previous.height);
  }

  canvas.width = width;
  canvas.height = height;
  overlay.width = width;
  overlay.height = height;
  contentCanvas.width = width;
  contentCanvas.height = height;

  fitCanvasToShell();
  render();
}

function scaleActions(scaleX, scaleY) {
  const scalePoint = (point) => {
    point.x *= scaleX;
    point.y *= scaleY;
  };

  const scaleAction = (action) => {
    if (action.type === "stroke") {
      action.points.forEach(scalePoint);
      action.size *= Math.sqrt(scaleX * scaleY);
    }

    if (action.type === "shape" || action.type === "arrow" || action.type === "ruler") {
      scalePoint(action.start);
      scalePoint(action.end);
      action.size *= Math.sqrt(scaleX * scaleY);
    }

    if (action.type === "text") {
      action.x *= scaleX;
      action.y *= scaleY;
      action.size *= Math.sqrt(scaleX * scaleY);
    }
  };

  state.actions.forEach(scaleAction);
  state.redo.forEach(scaleAction);
}

function drawScene(targetCtx, width = canvas.width, height = canvas.height) {
  targetCtx.clearRect(0, 0, width, height);
  drawBackground(targetCtx, width, height, state.background);

  contentCanvas.width = width;
  contentCanvas.height = height;
  const layerCtx = contentCanvas.getContext("2d");
  layerCtx.clearRect(0, 0, width, height);

  for (const action of state.actions) {
    drawAction(layerCtx, action);
  }

  targetCtx.drawImage(contentCanvas, 0, 0);
}

function render() {
  drawScene(ctx);
  drawOverlay();
  updateButtons();
  updateStatus();
}

function drawBackground(targetCtx, width, height, key) {
  const background = backgrounds[key] || backgrounds.white;

  if (background.type === "transparent") {
    return;
  }

  if (background.type === "solid") {
    targetCtx.fillStyle = background.color;
    targetCtx.fillRect(0, 0, width, height);
    return;
  }

  if (background.type === "gradient") {
    const gradient = targetCtx.createLinearGradient(0, 0, width, height);
    background.colors.forEach((color, index) => {
      gradient.addColorStop(index / (background.colors.length - 1), color);
    });
    targetCtx.fillStyle = gradient;
    targetCtx.fillRect(0, 0, width, height);
    return;
  }

  targetCtx.fillStyle = background.color;
  targetCtx.fillRect(0, 0, width, height);

  if (background.type === "grid") {
    drawGridBackground(targetCtx, width, height, background);
  }

  if (background.type === "dots") {
    drawDotsBackground(targetCtx, width, height, background);
  }

  if (background.type === "paper") {
    drawPaperBackground(targetCtx, width, height, background);
  }
}

function drawGridBackground(targetCtx, width, height, background) {
  targetCtx.save();
  targetCtx.lineWidth = 1;

  for (let x = 0; x <= width; x += 40) {
    targetCtx.strokeStyle = x % 200 === 0 ? background.major : background.line;
    targetCtx.beginPath();
    targetCtx.moveTo(x + 0.5, 0);
    targetCtx.lineTo(x + 0.5, height);
    targetCtx.stroke();
  }

  for (let y = 0; y <= height; y += 40) {
    targetCtx.strokeStyle = y % 200 === 0 ? background.major : background.line;
    targetCtx.beginPath();
    targetCtx.moveTo(0, y + 0.5);
    targetCtx.lineTo(width, y + 0.5);
    targetCtx.stroke();
  }

  targetCtx.restore();
}

function drawDotsBackground(targetCtx, width, height, background) {
  targetCtx.save();
  targetCtx.fillStyle = background.dot;

  for (let x = 24; x < width; x += 36) {
    for (let y = 24; y < height; y += 36) {
      targetCtx.beginPath();
      targetCtx.arc(x, y, 2.5, 0, Math.PI * 2);
      targetCtx.fill();
    }
  }

  targetCtx.restore();
}

function drawPaperBackground(targetCtx, width, height, background) {
  targetCtx.save();
  targetCtx.strokeStyle = background.line;
  targetCtx.lineWidth = 1;

  for (let y = 72; y < height; y += 42) {
    targetCtx.beginPath();
    targetCtx.moveTo(0, y + 0.5);
    targetCtx.lineTo(width, y + 0.5);
    targetCtx.stroke();
  }

  targetCtx.strokeStyle = "rgba(255, 79, 63, 0.35)";
  targetCtx.beginPath();
  targetCtx.moveTo(96.5, 0);
  targetCtx.lineTo(96.5, height);
  targetCtx.stroke();
  targetCtx.restore();
}

function drawAction(targetCtx, action) {
  if (action.type === "stroke") {
    drawStroke(targetCtx, action);
  }

  if (action.type === "shape") {
    drawShape(targetCtx, action);
  }

  if (action.type === "arrow") {
    drawArrow(targetCtx, action);
  }

  if (action.type === "ruler") {
    drawRulerLine(targetCtx, action);
  }

  if (action.type === "text") {
    drawText(targetCtx, action);
  }
}

function drawStroke(targetCtx, action) {
  const points = action.points;
  if (!points.length) return;

  targetCtx.save();
  targetCtx.lineCap = "round";
  targetCtx.lineJoin = "round";
  targetCtx.lineWidth = action.size;

  if (action.mode === "eraser") {
    targetCtx.globalCompositeOperation = "destination-out";
    targetCtx.strokeStyle = "rgba(0, 0, 0, 1)";
  } else {
    targetCtx.strokeStyle = action.color;
  }

  targetCtx.beginPath();
  targetCtx.moveTo(points[0].x, points[0].y);

  if (points.length === 1) {
    targetCtx.lineTo(points[0].x + 0.1, points[0].y + 0.1);
  } else {
    for (let index = 1; index < points.length - 1; index += 1) {
      const mid = midpoint(points[index], points[index + 1]);
      targetCtx.quadraticCurveTo(points[index].x, points[index].y, mid.x, mid.y);
    }
    const last = points[points.length - 1];
    targetCtx.lineTo(last.x, last.y);
  }

  targetCtx.stroke();
  targetCtx.restore();
}

function getRect(start, end) {
  return {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y)
  };
}

function drawShape(targetCtx, action) {
  const rect = getRect(action.start, action.end);
  if (rect.width < 2 || rect.height < 2) return;

  targetCtx.save();
  targetCtx.lineWidth = action.size;
  targetCtx.lineJoin = "round";
  targetCtx.strokeStyle = action.color;
  targetCtx.fillStyle = action.fillColor || action.color;

  targetCtx.beginPath();
  buildShapePath(targetCtx, action.shape, rect);

  if (action.fill) {
    targetCtx.globalAlpha = 0.2;
    targetCtx.fill();
    targetCtx.globalAlpha = 1;
  }

  targetCtx.stroke();
  targetCtx.restore();
}

function buildShapePath(targetCtx, shape, rect) {
  const { x, y, width, height } = rect;
  const cx = x + width / 2;
  const cy = y + height / 2;

  if (shape === "ellipse") {
    targetCtx.ellipse(cx, cy, width / 2, height / 2, 0, 0, Math.PI * 2);
    return;
  }

  if (shape === "triangle") {
    targetCtx.moveTo(cx, y);
    targetCtx.lineTo(x + width, y + height);
    targetCtx.lineTo(x, y + height);
    targetCtx.closePath();
    return;
  }

  if (shape === "diamond") {
    targetCtx.moveTo(cx, y);
    targetCtx.lineTo(x + width, cy);
    targetCtx.lineTo(cx, y + height);
    targetCtx.lineTo(x, cy);
    targetCtx.closePath();
    return;
  }

  if (shape === "star") {
    const outer = Math.min(width, height) / 2;
    const inner = outer * 0.44;
    for (let index = 0; index < 10; index += 1) {
      const radius = index % 2 === 0 ? outer : inner;
      const angle = -Math.PI / 2 + (index * Math.PI) / 5;
      const px = cx + Math.cos(angle) * radius;
      const py = cy + Math.sin(angle) * radius;
      if (index === 0) targetCtx.moveTo(px, py);
      else targetCtx.lineTo(px, py);
    }
    targetCtx.closePath();
    return;
  }

  if (shape === "heart") {
    targetCtx.moveTo(cx, y + height);
    targetCtx.bezierCurveTo(x - width * 0.05, y + height * 0.48, x + width * 0.12, y, cx, y + height * 0.28);
    targetCtx.bezierCurveTo(x + width * 0.88, y, x + width * 1.05, y + height * 0.48, cx, y + height);
    targetCtx.closePath();
    return;
  }

  if (shape === "bubble") {
    const boxHeight = height * 0.82;
    const radius = Math.min(28, width * 0.12, boxHeight * 0.2);
    const right = x + width;
    const bottom = y + boxHeight;

    targetCtx.moveTo(x + radius, y);
    targetCtx.lineTo(right - radius, y);
    targetCtx.quadraticCurveTo(right, y, right, y + radius);
    targetCtx.lineTo(right, bottom - radius);
    targetCtx.quadraticCurveTo(right, bottom, right - radius, bottom);
    targetCtx.lineTo(x + width * 0.34, bottom);
    targetCtx.lineTo(x + width * 0.18, y + height);
    targetCtx.lineTo(x + width * 0.22, bottom);
    targetCtx.lineTo(x + radius, bottom);
    targetCtx.quadraticCurveTo(x, bottom, x, bottom - radius);
    targetCtx.lineTo(x, y + radius);
    targetCtx.quadraticCurveTo(x, y, x + radius, y);
    return;
  }

  roundedRectPath(targetCtx, x, y, width, height, Math.min(18, width * 0.12, height * 0.12));
}

function roundedRectPath(targetCtx, x, y, width, height, radius) {
  const safeRadius = Math.min(radius, width / 2, height / 2);
  targetCtx.moveTo(x + safeRadius, y);
  targetCtx.lineTo(x + width - safeRadius, y);
  targetCtx.quadraticCurveTo(x + width, y, x + width, y + safeRadius);
  targetCtx.lineTo(x + width, y + height - safeRadius);
  targetCtx.quadraticCurveTo(x + width, y + height, x + width - safeRadius, y + height);
  targetCtx.lineTo(x + safeRadius, y + height);
  targetCtx.quadraticCurveTo(x, y + height, x, y + height - safeRadius);
  targetCtx.lineTo(x, y + safeRadius);
  targetCtx.quadraticCurveTo(x, y, x + safeRadius, y);
  targetCtx.closePath();
}

function drawArrow(targetCtx, action) {
  const start = action.start;
  const end = action.end;
  const length = distance(start, end);
  if (length < 4) return;

  const unitX = (end.x - start.x) / length;
  const unitY = (end.y - start.y) / length;
  const normalX = -unitY;
  const normalY = unitX;
  const size = Math.max(6, action.size);
  const headLength = clamp(size * 3.2, 28, 120);
  const headWidth = clamp(size * 2.25, 22, 100);
  const shaftEnd = {
    x: end.x - unitX * headLength * 0.62,
    y: end.y - unitY * headLength * 0.62
  };

  targetCtx.save();
  targetCtx.lineCap = "round";
  targetCtx.lineJoin = "round";
  targetCtx.strokeStyle = action.color;
  targetCtx.fillStyle = action.color;
  targetCtx.lineWidth = size;

  targetCtx.beginPath();
  targetCtx.moveTo(start.x, start.y);
  targetCtx.lineTo(shaftEnd.x, shaftEnd.y);
  targetCtx.stroke();

  targetCtx.beginPath();
  targetCtx.moveTo(end.x, end.y);
  targetCtx.lineTo(end.x - unitX * headLength + normalX * headWidth * 0.5, end.y - unitY * headLength + normalY * headWidth * 0.5);
  targetCtx.lineTo(end.x - unitX * headLength - normalX * headWidth * 0.5, end.y - unitY * headLength - normalY * headWidth * 0.5);
  targetCtx.closePath();
  targetCtx.fill();

  if (size >= 16) {
    targetCtx.globalAlpha = 0.22;
    targetCtx.strokeStyle = "#ffffff";
    targetCtx.lineWidth = Math.max(2, size * 0.22);
    targetCtx.beginPath();
    targetCtx.moveTo(start.x + unitX * size, start.y + unitY * size);
    targetCtx.lineTo(shaftEnd.x - unitX * size * 0.4, shaftEnd.y - unitY * size * 0.4);
    targetCtx.stroke();
  }

  targetCtx.restore();
}

function drawRulerLine(targetCtx, action) {
  const length = distance(action.start, action.end);
  if (length < 3) return;

  targetCtx.save();
  targetCtx.lineCap = "round";
  targetCtx.lineJoin = "round";
  targetCtx.strokeStyle = action.color;
  targetCtx.fillStyle = action.color;
  targetCtx.lineWidth = Math.max(2, action.size * 0.45);
  targetCtx.beginPath();
  targetCtx.moveTo(action.start.x, action.start.y);
  targetCtx.lineTo(action.end.x, action.end.y);
  targetCtx.stroke();

  targetCtx.beginPath();
  targetCtx.arc(action.start.x, action.start.y, Math.max(4, action.size * 0.4), 0, Math.PI * 2);
  targetCtx.arc(action.end.x, action.end.y, Math.max(4, action.size * 0.4), 0, Math.PI * 2);
  targetCtx.fill();

  const label = `${Math.round(length)} px`;
  const mid = midpoint(action.start, action.end);
  targetCtx.font = "700 26px Inter, system-ui, sans-serif";
  const labelWidth = targetCtx.measureText(label).width + 28;
  const labelHeight = 40;
  const labelX = clamp(mid.x - labelWidth / 2, 8, canvas.width - labelWidth - 8);
  const labelY = clamp(mid.y - labelHeight - 12, 8, canvas.height - labelHeight - 8);

  targetCtx.fillStyle = "rgba(255, 255, 255, 0.88)";
  roundedRectPath(targetCtx, labelX, labelY, labelWidth, labelHeight, 8);
  targetCtx.fill();
  targetCtx.strokeStyle = "rgba(24, 24, 24, 0.12)";
  targetCtx.lineWidth = 1;
  targetCtx.stroke();
  targetCtx.fillStyle = action.color;
  targetCtx.fillText(label, labelX + 14, labelY + 27);
  targetCtx.restore();
}

function drawText(targetCtx, action) {
  const lines = action.text.split("\n");
  const lineHeight = action.size * 1.18;
  const outline = action.color.toLowerCase() === "#ffffff" ? "rgba(24, 24, 24, 0.34)" : "rgba(255, 255, 255, 0.58)";

  targetCtx.save();
  targetCtx.font = `800 ${action.size}px Inter, system-ui, sans-serif`;
  targetCtx.textBaseline = "top";
  targetCtx.lineJoin = "round";
  targetCtx.lineWidth = Math.max(3, action.size * 0.08);
  targetCtx.strokeStyle = outline;
  targetCtx.fillStyle = action.color;

  lines.forEach((line, index) => {
    const y = action.y + index * lineHeight;
    targetCtx.strokeText(line, action.x, y);
    targetCtx.fillText(line, action.x, y);
  });

  targetCtx.restore();
}

function drawOverlay() {
  overlayCtx.clearRect(0, 0, overlay.width, overlay.height);

  if (state.showRuler) {
    drawRulerOverlay();
  }

  if (state.current && state.current.type !== "stroke") {
    overlayCtx.save();
    overlayCtx.globalAlpha = 0.84;
    drawAction(overlayCtx, state.current);
    overlayCtx.restore();
  }
}

function drawRulerOverlay() {
  const width = overlay.width;
  const height = overlay.height;
  const major = 100;
  const minor = 25;

  overlayCtx.save();
  overlayCtx.fillStyle = "rgba(255, 255, 255, 0.62)";
  overlayCtx.fillRect(0, 0, width, 34);
  overlayCtx.fillRect(0, 0, 44, height);
  overlayCtx.strokeStyle = "rgba(24, 24, 24, 0.22)";
  overlayCtx.fillStyle = "rgba(24, 24, 24, 0.58)";
  overlayCtx.lineWidth = 1;
  overlayCtx.font = "600 20px Inter, system-ui, sans-serif";

  for (let x = 0; x <= width; x += minor) {
    const isMajor = x % major === 0;
    overlayCtx.beginPath();
    overlayCtx.moveTo(x + 0.5, 0);
    overlayCtx.lineTo(x + 0.5, isMajor ? 30 : 18);
    overlayCtx.stroke();
    if (isMajor && x > 0) overlayCtx.fillText(String(x), x + 4, 24);
  }

  for (let y = 0; y <= height; y += minor) {
    const isMajor = y % major === 0;
    overlayCtx.beginPath();
    overlayCtx.moveTo(0, y + 0.5);
    overlayCtx.lineTo(isMajor ? 40 : 24, y + 0.5);
    overlayCtx.stroke();
    if (isMajor && y > 0) overlayCtx.fillText(String(y), 4, y + 22);
  }

  overlayCtx.restore();
}

function beginDraw(event) {
  if (event.button !== undefined && event.button !== 0) return;

  const point = getPoint(event);

  if (state.tool === "text") {
    openTextEditor(point);
    return;
  }

  overlay.setPointerCapture(event.pointerId);
  state.isDrawing = true;
  state.redo = [];

  if (state.tool === "brush" || state.tool === "eraser") {
    state.current = {
      type: "stroke",
      mode: state.tool,
      color: state.color,
      size: state.tool === "eraser" ? state.size * 1.45 : state.size,
      points: [point]
    };
    state.actions.push(state.current);
    render();
    spawnSpark(event);
    return;
  }

  if (state.tool === "shape") {
    state.current = {
      type: "shape",
      shape: state.shape,
      start: point,
      end: point,
      color: state.color,
      fillColor: state.color,
      fill: state.fillShape,
      size: state.size
    };
  }

  if (state.tool === "arrow") {
    state.current = {
      type: "arrow",
      start: point,
      end: point,
      color: state.color,
      size: Math.max(state.size, 12)
    };
  }

  if (state.tool === "ruler") {
    state.current = {
      type: "ruler",
      start: point,
      end: point,
      color: state.color,
      size: state.size
    };
  }

  drawOverlay();
}

function moveDraw(event) {
  if (!state.isDrawing || !state.current) return;

  const point = getPoint(event);

  if (state.current.type === "stroke") {
    const points = state.current.points;
    const previous = points[points.length - 1];
    if (distance(previous, point) > 1.4) {
      points.push(point);
      render();
      spawnSpark(event);
    }
    return;
  }

  state.current.end = point;
  drawOverlay();
}

function endDraw(event) {
  if (!state.isDrawing || !state.current) return;

  if (state.current.type === "stroke") {
    if (state.current.points.length === 1) {
      const point = state.current.points[0];
      state.current.points.push({ x: point.x + 0.1, y: point.y + 0.1, pressure: point.pressure });
    }
    state.current = null;
    state.isDrawing = false;
    render();
    if (event?.pointerId !== undefined && overlay.hasPointerCapture(event.pointerId)) {
      overlay.releasePointerCapture(event.pointerId);
    }
    return;
  }

  if (distance(state.current.start, state.current.end) > 4) {
    state.actions.push(state.current);
  }

  state.current = null;
  state.isDrawing = false;
  render();

  if (event?.pointerId !== undefined && overlay.hasPointerCapture(event.pointerId)) {
    overlay.releasePointerCapture(event.pointerId);
  }
}

function cancelDraw(event) {
  if (state.current?.type === "stroke") {
    state.actions.pop();
  }
  state.current = null;
  state.isDrawing = false;
  if (event?.pointerId !== undefined && overlay.hasPointerCapture(event.pointerId)) {
    overlay.releasePointerCapture(event.pointerId);
  }
  render();
}

function openTextEditor(point) {
  state.editorPoint = point;
  textInput.value = "";
  textEditor.hidden = false;
  positionTextEditor(point);
  textInput.focus();
}

function positionTextEditor(point) {
  const frameRect = canvasFrame.getBoundingClientRect();
  const editorWidth = textEditor.offsetWidth || 280;
  const editorHeight = textEditor.offsetHeight || 150;
  const left = (point.x / canvas.width) * frameRect.width;
  const top = (point.y / canvas.height) * frameRect.height;
  const fontSize = clamp((state.textSize * frameRect.width) / canvas.width, 16, 40);

  textEditor.style.left = `${clamp(left, 8, frameRect.width - editorWidth - 8)}px`;
  textEditor.style.top = `${clamp(top, 8, frameRect.height - editorHeight - 8)}px`;
  textInput.style.fontSize = `${fontSize}px`;
}

function commitText() {
  const text = textInput.value.replace(/\s+$/g, "");

  if (text.trim() && state.editorPoint) {
    state.actions.push({
      type: "text",
      text,
      x: state.editorPoint.x,
      y: state.editorPoint.y,
      color: state.color,
      size: state.textSize
    });
    state.redo = [];
  }

  closeTextEditor();
  render();
}

function closeTextEditor() {
  textEditor.hidden = true;
  textInput.value = "";
  state.editorPoint = null;
}

function spawnSpark(event) {
  const now = performance.now();
  if (now - state.lastSpark < 45 || state.tool === "eraser") return;
  state.lastSpark = now;

  const spark = document.createElement("span");
  spark.className = "spark";
  spark.style.left = `${event.clientX}px`;
  spark.style.top = `${event.clientY}px`;
  spark.style.color = state.color;
  spark.style.setProperty("--spark-x", `${(Math.random() - 0.5) * 42}px`);
  spark.style.setProperty("--spark-y", `${-18 - Math.random() * 34}px`);
  document.body.append(spark);
  window.setTimeout(() => spark.remove(), 560);
}

function setTool(tool) {
  state.tool = tool;
  overlay.style.cursor = tool === "text" ? "text" : "crosshair";
  document.querySelectorAll("[data-tool]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.tool === tool);
  });
  updateStatus();
}

function setShape(shape) {
  state.shape = shape;
  setTool("shape");
  document.querySelectorAll("[data-shape]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.shape === shape);
  });
  updateStatus();
}

function setColor(color) {
  state.color = color;
  colorPicker.value = color;
  document.querySelectorAll("[data-color]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.color.toLowerCase() === color.toLowerCase());
  });
  updateStatus();
}

function setBackground(background) {
  state.background = background;
  document.querySelectorAll("[data-bg]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.bg === background);
  });
  render();
}

function setFormat(format, shouldScale = true) {
  const next = formats[format];
  if (!next) return;
  state.format = format;
  formatBadge.textContent = next.label;
  setCanvasSize(next.width, next.height, shouldScale);
}

function updateButtons() {
  document.querySelector("#undoBtn").disabled = state.actions.length === 0;
  document.querySelector("#redoBtn").disabled = state.redo.length === 0;
}

function updateStatus() {
  const format = formats[state.format];
  const detail = state.tool === "text" ? `${state.textSize} px` : `${Math.round(state.size)} px`;
  statusLine.textContent = `${toolNames[state.tool]} · ${detail} · ${format.width} x ${format.height}`;
  sizeOutput.textContent = Math.round(state.size);
  textSizeOutput.textContent = Math.round(state.textSize);
}

function undo() {
  const action = state.actions.pop();
  if (!action) return;
  state.redo.push(action);
  render();
}

function redo() {
  const action = state.redo.pop();
  if (!action) return;
  state.actions.push(action);
  render();
}

function clearDrawing() {
  if (!state.actions.length) return;
  const shouldClear = window.confirm("Очистить рисунок?");
  if (!shouldClear) return;
  state.actions = [];
  state.redo = [];
  render();
}

function savePng() {
  exportCanvas.width = canvas.width;
  exportCanvas.height = canvas.height;
  const exportCtx = exportCanvas.getContext("2d");
  drawScene(exportCtx, exportCanvas.width, exportCanvas.height);

  exportCanvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const date = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `risovalka-${state.format}-${date}.png`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 800);
  }, "image/png");
}

overlay.addEventListener("pointerdown", beginDraw);
overlay.addEventListener("pointermove", moveDraw);
overlay.addEventListener("pointerup", endDraw);
overlay.addEventListener("pointerleave", endDraw);
overlay.addEventListener("pointercancel", cancelDraw);

document.querySelectorAll("[data-tool]").forEach((button) => {
  button.addEventListener("click", () => setTool(button.dataset.tool));
});

document.querySelectorAll("[data-shape]").forEach((button) => {
  button.addEventListener("click", () => setShape(button.dataset.shape));
});

document.querySelectorAll("[data-color]").forEach((button) => {
  button.addEventListener("click", () => setColor(button.dataset.color));
});

document.querySelectorAll("[data-bg]").forEach((button) => {
  button.addEventListener("click", () => setBackground(button.dataset.bg));
});

sizeRange.addEventListener("input", () => {
  state.size = Number(sizeRange.value);
  updateStatus();
});

textSizeRange.addEventListener("input", () => {
  state.textSize = Number(textSizeRange.value);
  updateStatus();
  if (!textEditor.hidden && state.editorPoint) positionTextEditor(state.editorPoint);
});

colorPicker.addEventListener("input", () => setColor(colorPicker.value));

fillShape.addEventListener("change", () => {
  state.fillShape = fillShape.checked;
});

rulerToggle.addEventListener("change", () => {
  state.showRuler = rulerToggle.checked;
  drawOverlay();
});

formatSelect.addEventListener("change", () => {
  setFormat(formatSelect.value, true);
});

document.querySelector("#undoBtn").addEventListener("click", undo);
document.querySelector("#redoBtn").addEventListener("click", redo);
document.querySelector("#clearBtn").addEventListener("click", clearDrawing);
document.querySelector("#saveBtn").addEventListener("click", savePng);

applyTextBtn.addEventListener("click", commitText);
cancelTextBtn.addEventListener("click", () => {
  closeTextEditor();
  drawOverlay();
});

textInput.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    closeTextEditor();
    drawOverlay();
  }

  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    commitText();
  }
});

window.addEventListener("resize", fitCanvasToShell);

if ("ResizeObserver" in window) {
  const observer = new ResizeObserver(fitCanvasToShell);
  observer.observe(canvasShell);
}

setFormat("a4", false);
render();
