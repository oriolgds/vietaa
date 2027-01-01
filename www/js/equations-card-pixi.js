/*
 * PixiJS renderer for the equations card.
 *
 * The DOM remains the semantic and interaction backbone. Pixi draws a
 * transparent, card-local visual mirror above it; the canvas deliberately
 * has pointer-events: none so native focus, keyboards and scrolling keep
 * working. If the runtime cannot start, the original DOM UI is left intact.
 */

const PIXI_RUNTIME_URL = new URL("../vendor/pixi.min.js", import.meta.url).href;
const TEXT_NODE = 3;
const ELEMENT_NODE = 1;

export function clamp01(value) {
  return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
}

export function easeOutCubic(value) {
  const t = clamp01(value);
  return 1 - (1 - t) ** 3;
}

export function easeSpring(value) {
  const t = clamp01(value);
  return 1 - (1 - t) ** 4 * Math.cos(t * Math.PI * 1.5);
}

export function parseCssColor(value) {
  const input = String(value || "").trim().toLowerCase();
  if (!input || input === "transparent" || input === "none") {
    return { color: 0x000000, alpha: 0 };
  }
  if (input === "white") return { color: 0xffffff, alpha: 1 };
  if (input === "black") return { color: 0x000000, alpha: 1 };

  const hex = input.match(/^#([\da-f]{3,8})$/i);
  if (hex) {
    let value = hex[1];
    if (value.length === 3 || value.length === 4) {
      value = [...value].map((character) => character + character).join("");
    }
    if (value.length === 6 || value.length === 8) {
      const color = Number.parseInt(value.slice(0, 6), 16);
      const alpha = value.length === 8
        ? Number.parseInt(value.slice(6, 8), 16) / 255
        : 1;
      return { color, alpha };
    }
  }

  const rgb = input.match(/^rgba?\(\s*([^)]+)\)$/);
  if (rgb) {
    const parts = rgb[1].replace("/", ",").split(/[\s,]+/).filter(Boolean);
    const channels = parts.slice(0, 3).map((part) => Number.parseFloat(part));
    if (channels.length === 3 && channels.every(Number.isFinite)) {
      const [r, g, b] = channels.map((channel) => Math.min(255, Math.max(0, channel)));
      const alpha = parts.length > 3 ? Number.parseFloat(parts[3]) : 1;
      return {
        color: (r << 16) | (g << 8) | b,
        alpha: clamp01(Number.isFinite(alpha) ? alpha : 1),
      };
    }
  }

  return { color: 0xffffff, alpha: 1 };
}

export function scaleFromTransform(transform) {
  const value = String(transform || "");
  if (!value || value === "none") return 1;
  const scale = value.match(/scaleX\(\s*(-?\d*\.?\d+)/i);
  if (scale) return Number.parseFloat(scale[1]) || 0;
  const matrix = value.match(/^matrix\(([^)]+)\)$/i);
  if (matrix) {
    const values = matrix[1].split(",").map((part) => Number.parseFloat(part));
    return Number.isFinite(values[0]) ? values[0] : 1;
  }
  const matrix3d = value.match(/^matrix3d\(([^)]+)\)$/i);
  if (matrix3d) {
    const values = matrix3d[1].split(",").map((part) => Number.parseFloat(part));
    return Number.isFinite(values[0]) ? values[0] : 1;
  }
  return 1;
}

export function transitionDuration(value) {
  const input = String(value || "");
  if (!input || input === "none") return 0;
  let duration = 0;
  for (const match of input.matchAll(/(\d*\.?\d+)(ms|s)\b/gi)) {
    const amount = Number.parseFloat(match[1]);
    if (Number.isFinite(amount)) {
      duration = Math.max(duration, amount * (match[2].toLowerCase() === "ms" ? 1 : 1000));
    }
  }
  return duration;
}

function cssNumber(value, fallback = 0) {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function rectOf(element) {
  const rect = element.getBoundingClientRect();
  return {
    x: rect.left,
    y: rect.top,
    width: rect.width,
    height: rect.height,
  };
}

function localRect(rect, origin) {
  return { x: rect.x - origin.x, y: rect.y - origin.y, width: rect.width, height: rect.height };
}

function isRenderable(element, rect = rectOf(element)) {
  if (!element || element.hidden) return false;
  const style = getComputedStyle(element);
  if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse") {
    return false;
  }
  return rect.width > 0.01 && rect.height > 0.01 && element.getClientRects().length > 0;
}

function clearContainer(container) {
  for (const child of container.removeChildren()) {
    child.destroy({ children: true });
  }
}

function reducedMotion() {
  return Boolean(
    typeof window !== "undefined"
    && window.matchMedia
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function motionProfile() {
  if (typeof window === "undefined") return "balanced";
  return window.VietaaMotion && typeof window.VietaaMotion.getProfile === "function"
    ? window.VietaaMotion.getProfile()
    : "balanced";
}

function createText(PIXI, value, style, options = {}) {
  const color = parseCssColor(options.color || style.color || style.fill || "#ffffff");
  const fontSize = Math.max(1, cssNumber(style.fontSize, 16));
  const textStyle = {
    fontFamily: style.fontFamily || "sans-serif",
    fontSize,
    fontWeight: style.fontWeight || "400",
    fontStyle: style.fontStyle || "normal",
    fill: color.color,
    letterSpacing: cssNumber(style.letterSpacing, 0),
  };
  const lineHeight = cssNumber(style.lineHeight, 0);
  if (lineHeight > 0) textStyle.lineHeight = lineHeight;
  if (options.wordWrap && options.wordWrapWidth > 0) {
    textStyle.wordWrap = true;
    textStyle.wordWrapWidth = options.wordWrapWidth;
  }
  const text = new PIXI.Text({
    text: String(value),
    style: textStyle,
    resolution: options.resolution || 1,
  });
  text.anchor.set(options.anchorX ?? 0, options.anchorY ?? 0.5);
  text.alpha = color.alpha * (options.alpha ?? 1);
  text.eventMode = "none";
  return text;
}

function drawCssShadows(graphics, shadow, rect, radius) {
  if (!shadow || shadow === "none") return;
  const pattern = /(rgba?\([^)]+\)|#[0-9a-f]{3,8})\s+(-?\d*\.?\d+)px\s+(-?\d*\.?\d+)px\s+(\d*\.?\d+)px(?:\s+(-?\d*\.?\d+)px)?(\s+inset)?/gi;
  for (const match of shadow.matchAll(pattern)) {
    const color = parseCssColor(match[1]);
    const offsetX = cssNumber(match[2], 0);
    const offsetY = cssNumber(match[3], 0);
    const blur = cssNumber(match[4], 0);
    const spread = cssNumber(match[5], 0);
    const inset = Boolean(match[6]);
    if (inset) {
      if (offsetY > 0) {
        graphics.moveTo(rect.x + radius, rect.y + 0.5)
          .lineTo(rect.x + rect.width - radius, rect.y + 0.5)
          .stroke({ color: color.color, alpha: color.alpha * 0.5, width: 1 });
      }
      continue;
    }
    if (blur === 0 && spread > 0) {
      const expansion = spread / 2;
      graphics.roundRect(
        rect.x + offsetX - expansion,
        rect.y + offsetY - expansion,
        rect.width + expansion * 2,
        rect.height + expansion * 2,
        radius + expansion
      ).stroke({ color: color.color, alpha: color.alpha, width: spread });
      continue;
    }
    const expansion = Math.max(0, spread + blur / 2);
    if (expansion <= 0) continue;
    for (let step = 3; step >= 1; step -= 1) {
      const current = expansion * step / 3;
      graphics.roundRect(
        rect.x + offsetX - current,
        rect.y + offsetY - current,
        rect.width + current * 2,
        rect.height + current * 2,
        radius + current
      ).stroke({
        color: color.color,
        alpha: color.alpha * (0.04 + (3 - step) * 0.025),
        width: Math.max(1, blur / 3),
      });
    }
  }
}

function drawElementBox(PIXI, element, container, origin) {
  const style = getComputedStyle(element);
  const rect = localRect(rectOf(element), origin);
  if (rect.width <= 0 || rect.height <= 0) return;

  const fill = parseCssColor(style.backgroundColor);
  const border = parseCssColor(style.borderTopColor);
  const widths = {
    top: cssNumber(style.borderTopWidth, 0),
    right: cssNumber(style.borderRightWidth, 0),
    bottom: cssNumber(style.borderBottomWidth, 0),
    left: cssNumber(style.borderLeftWidth, 0),
  };
  const borderWidth = Math.max(...Object.values(widths));
  const hasBorder = borderWidth > 0 && border.alpha > 0.001;
  const hasFill = fill.alpha > 0.001;
  const shadow = style.boxShadow && style.boxShadow !== "none" ? style.boxShadow : "";
  if (!hasFill && !hasBorder && !shadow) return;

  const graphics = new PIXI.Graphics();
  graphics.alpha = cssNumber(style.opacity, 1);
  const radius = Math.max(0, Math.min(
    cssNumber(style.borderTopLeftRadius, 0),
    rect.width / 2,
    rect.height / 2
  ));

  drawCssShadows(graphics, shadow, rect, radius);

  if (hasFill) {
    graphics.roundRect(rect.x, rect.y, rect.width, rect.height, radius)
      .fill({ color: fill.color, alpha: fill.alpha });
  }

  if (hasBorder) {
    const uniform = Object.values(widths).every((width) => Math.abs(width - borderWidth) < 0.1);
    if (uniform && radius > 0) {
      graphics.roundRect(
        rect.x + borderWidth / 2,
        rect.y + borderWidth / 2,
        Math.max(0, rect.width - borderWidth),
        Math.max(0, rect.height - borderWidth),
        Math.max(0, radius - borderWidth / 2)
      ).stroke({ color: border.color, alpha: border.alpha, width: borderWidth });
    } else {
      const stroke = { color: border.color, alpha: border.alpha };
      if (widths.top > 0) {
        graphics.moveTo(rect.x, rect.y + widths.top / 2)
          .lineTo(rect.x + rect.width, rect.y + widths.top / 2)
          .stroke({ ...stroke, width: widths.top });
      }
      if (widths.right > 0) {
        graphics.moveTo(rect.x + rect.width - widths.right / 2, rect.y)
          .lineTo(rect.x + rect.width - widths.right / 2, rect.y + rect.height)
          .stroke({ ...stroke, width: widths.right });
      }
      if (widths.bottom > 0) {
        graphics.moveTo(rect.x, rect.y + rect.height - widths.bottom / 2)
          .lineTo(rect.x + rect.width, rect.y + rect.height - widths.bottom / 2)
          .stroke({ ...stroke, width: widths.bottom });
      }
      if (widths.left > 0) {
        graphics.moveTo(rect.x + widths.left / 2, rect.y)
          .lineTo(rect.x + widths.left / 2, rect.y + rect.height)
          .stroke({ ...stroke, width: widths.left });
      }
    }
  }
  container.addChild(graphics);
}

function drawTextNode(PIXI, node, container, origin, resolution) {
  const parent = node.parentElement;
  if (!parent) return;
  const value = node.textContent.replace(/[\t\n\r ]+/g, " ");
  if (!value.trim()) return;
  const range = document.createRange();
  range.selectNodeContents(node);
  const rect = range.getBoundingClientRect();
  if (typeof range.detach === "function") range.detach();
  if (rect.width <= 0.01 || rect.height <= 0.01) return;

  const style = getComputedStyle(parent);
  const fontSize = cssNumber(style.fontSize, 16);
  const multiline = rect.height > fontSize * 1.65;
  const text = createText(PIXI, value, style, {
    resolution,
    anchorX: 0,
    anchorY: multiline ? 0 : 0.5,
    wordWrap: multiline,
    wordWrapWidth: Math.max(1, rect.width),
    alpha: cssNumber(style.opacity, 1),
  });
  const local = localRect({ x: rect.left, y: rect.top, width: rect.width, height: rect.height }, origin);
  text.position.set(local.x, local.y + (multiline ? 0 : local.height / 2));
  container.addChild(text);
}

function drawInput(PIXI, input, container, origin, layer) {
  const rect = rectOf(input);
  if (rect.width <= 0 || rect.height <= 0) return;
  const style = getComputedStyle(input);
  const value = input.value || "";
  const hasValue = value.length > 0;
  const placeholderStyle = (() => {
    try {
      return getComputedStyle(input, "::placeholder");
    } catch (_error) {
      return style;
    }
  })();
  const text = createText(
    PIXI,
    hasValue ? value : (input.placeholder || ""),
    hasValue ? style : placeholderStyle,
    {
      resolution: layer.card.resolution,
      anchorX: 0.5,
      anchorY: 0.5,
      color: hasValue ? style.color : placeholderStyle.color,
      alpha: input.disabled ? 0.4 : 1,
    }
  );
  const local = localRect(rect, origin);
  text.position.set(local.x + local.width / 2, local.y + local.height / 2);
  container.addChild(text);

  const caret = new PIXI.Graphics();
  container.addChild(caret);
  const selection = input.selectionStart ?? value.length;
  const before = createText(PIXI, value.slice(0, selection), style, {
    resolution: layer.card.resolution,
    anchorX: 0,
    anchorY: 0.5,
  });
  const beforeWidth = before.width;
  before.destroy();
  const fullWidth = hasValue ? text.width : 0;
  const centerX = local.x + local.width / 2;
  const caretX = hasValue ? centerX - fullWidth / 2 + beforeWidth + 1 : centerX;
  const caretHeight = Math.max(12, cssNumber(style.fontSize, 20) * 1.2);
  const accent = parseCssColor(getComputedStyle(document.documentElement).getPropertyValue("--accent"));
  caret.rect(caretX, local.y + (local.height - caretHeight) / 2, 2, caretHeight)
    .fill({ color: accent.color, alpha: accent.alpha });
  layer.carets.push({
    input,
    well: input.closest(".root-well"),
    graphics: caret,
  });
}

export function parseSvgPath(data) {
  const tokens = String(data || "").match(/[a-zA-Z]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) || [];
  const subpaths = [];
  let points = [];
  let current = { x: 0, y: 0 };
  let start = current;
  let previousCubic = null;
  let previousQuadratic = null;
  let previousCommand = "";
  let command = null;
  let index = 0;

  const number = () => Number.parseFloat(tokens[index++]);
  const pushPoints = () => {
    if (points.length) subpaths.push(points);
    points = [];
  };
  const point = (x, y, relative) => relative
    ? { x: current.x + x, y: current.y + y }
    : { x, y };
  const cubic = (p1, p2, p3, steps = 16) => {
    const p0 = current;
    for (let step = 1; step <= steps; step += 1) {
      const t = step / steps;
      const mt = 1 - t;
      points.push({
        x: mt ** 3 * p0.x + 3 * mt ** 2 * t * p1.x + 3 * mt * t ** 2 * p2.x + t ** 3 * p3.x,
        y: mt ** 3 * p0.y + 3 * mt ** 2 * t * p1.y + 3 * mt * t ** 2 * p2.y + t ** 3 * p3.y,
      });
    }
    current = p3;
  };
  const quadratic = (p1, p2, steps = 14) => {
    const p0 = current;
    for (let step = 1; step <= steps; step += 1) {
      const t = step / steps;
      const mt = 1 - t;
      points.push({
        x: mt ** 2 * p0.x + 2 * mt * t * p1.x + t ** 2 * p2.x,
        y: mt ** 2 * p0.y + 2 * mt * t * p1.y + t ** 2 * p2.y,
      });
    }
    current = p2;
  };

  while (index < tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[index])) command = tokens[index++];
    if (!command) break;
    const relative = command === command.toLowerCase();
    const kind = command.toUpperCase();
    if (kind === "M") {
      pushPoints();
      const next = point(number(), number(), relative);
      points = [next];
      current = next;
      start = next;
      command = relative ? "l" : "L";
    } else if (kind === "L") {
      const next = point(number(), number(), relative);
      points.push(next);
      current = next;
    } else if (kind === "H") {
      const x = number();
      const next = { x: relative ? current.x + x : x, y: current.y };
      points.push(next);
      current = next;
    } else if (kind === "V") {
      const y = number();
      const next = { x: current.x, y: relative ? current.y + y : y };
      points.push(next);
      current = next;
    } else if (kind === "C") {
      const p1 = point(number(), number(), relative);
      const p2 = point(number(), number(), relative);
      const p3 = point(number(), number(), relative);
      cubic(p1, p2, p3);
      previousCubic = p2;
    } else if (kind === "S") {
      const p1 = previousCommand === "C" || previousCommand === "S"
        ? { x: current.x * 2 - previousCubic.x, y: current.y * 2 - previousCubic.y }
        : current;
      const p2 = point(number(), number(), relative);
      const p3 = point(number(), number(), relative);
      cubic(p1, p2, p3);
      previousCubic = p2;
    } else if (kind === "Q") {
      const p1 = point(number(), number(), relative);
      const p2 = point(number(), number(), relative);
      quadratic(p1, p2);
      previousQuadratic = p1;
    } else if (kind === "T") {
      const p1 = previousCommand === "Q" || previousCommand === "T"
        ? { x: current.x * 2 - previousQuadratic.x, y: current.y * 2 - previousQuadratic.y }
        : current;
      const p2 = point(number(), number(), relative);
      quadratic(p1, p2);
      previousQuadratic = p1;
    } else if (kind === "Z") {
      if (points.length) points.push(start);
      pushPoints();
      current = start;
      command = null;
    } else {
      index += 1;
      command = null;
    }
    if (kind !== "Z") previousCommand = kind;
  }
  pushPoints();
  return subpaths;
}

export function partialSubpaths(subpaths, progress) {
  const p = clamp01(progress);
  if (p >= 1) return subpaths;
  if (p <= 0) return [];
  const lengths = subpaths.map((points) => {
    let total = 0;
    for (let index = 1; index < points.length; index += 1) {
      total += Math.hypot(points[index].x - points[index - 1].x, points[index].y - points[index - 1].y);
    }
    return total;
  });
  let remaining = lengths.reduce((sum, length) => sum + length, 0) * p;
  const result = [];
  for (let pathIndex = 0; pathIndex < subpaths.length; pathIndex += 1) {
    const points = subpaths[pathIndex];
    if (points.length < 2 || remaining <= 0) break;
    const output = [points[0]];
    for (let index = 1; index < points.length; index += 1) {
      const from = points[index - 1];
      const to = points[index];
      const length = Math.hypot(to.x - from.x, to.y - from.y);
      if (length <= 0) continue;
      const take = Math.min(length, remaining);
      const ratio = take / length;
      output.push({
        x: from.x + (to.x - from.x) * ratio,
        y: from.y + (to.y - from.y) * ratio,
      });
      remaining -= take;
      if (remaining <= 0) break;
    }
    if (output.length > 1) result.push(output);
    if (remaining <= 0) break;
  }
  return result;
}

function drawDashedSegment(graphics, from, to, style, dash) {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  if (length <= 0) return;
  let distance = 0;
  let index = 0;
  let remaining = dash[0] || 1;
  let drawing = true;
  while (distance < length) {
    const step = Math.min(remaining, length - distance);
    if (drawing && step > 0) {
      const startRatio = distance / length;
      const endRatio = (distance + step) / length;
      graphics.moveTo(
        from.x + (to.x - from.x) * startRatio,
        from.y + (to.y - from.y) * startRatio
      ).lineTo(
        from.x + (to.x - from.x) * endRatio,
        from.y + (to.y - from.y) * endRatio
      );
    }
    distance += step;
    remaining -= step;
    if (remaining <= 0.0001) {
      index = (index + 1) % dash.length;
      remaining = dash[index] || 1;
      drawing = index % 2 === 0;
    }
  }
}

function drawSubpaths(graphics, subpaths, style, dash = []) {
  if (!subpaths.length) return;
  if (dash.length) {
    const normalized = dash.length % 2 ? [...dash, ...dash] : dash;
    for (const points of subpaths) {
      for (let index = 1; index < points.length; index += 1) {
        drawDashedSegment(graphics, points[index - 1], points[index], style, normalized);
      }
    }
  } else {
    for (const points of subpaths) {
      graphics.moveTo(points[0].x, points[0].y);
      for (let index = 1; index < points.length; index += 1) {
        graphics.lineTo(points[index].x, points[index].y);
      }
    }
  }
  graphics.stroke(style);
}

function svgColor(element, property, attribute) {
  const style = getComputedStyle(element);
  let value = style[property];
  const attributeValue = element.getAttribute(attribute);
  if ((!value || value === "none") && attributeValue) value = attributeValue;
  const variable = String(value || "").match(/^var\((--[^)]+)\)$/);
  if (variable) value = getComputedStyle(document.documentElement).getPropertyValue(variable[1]);
  return parseCssColor(value);
}

function svgDash(element) {
  const style = getComputedStyle(element);
  const value = style.strokeDasharray || element.getAttribute("stroke-dasharray") || "none";
  if (!value || value === "none") return [];
  return value.split(/[\s,]+/).map((part) => cssNumber(part, 0)).filter((part) => part > 0);
}

function renderSvg(PIXI, svg, container, origin, layer) {
  const rect = rectOf(svg);
  if (rect.width <= 0 || rect.height <= 0) return;
  const viewBoxValues = (svg.getAttribute("viewBox") || "0 0 420 140")
    .trim().split(/[\s,]+/).map((part) => Number.parseFloat(part));
  const viewBox = {
    x: viewBoxValues[0] || 0,
    y: viewBoxValues[1] || 0,
    width: viewBoxValues[2] || 420,
    height: viewBoxValues[3] || 140,
  };
  const scale = Math.min(rect.width / viewBox.width, rect.height / viewBox.height);
  const offsetX = rect.x - origin.x + (rect.width - viewBox.width * scale) / 2 - viewBox.x * scale;
  const offsetY = rect.y - origin.y + (rect.height - viewBox.height * scale) / 2 - viewBox.y * scale;
  const map = (x, y) => ({ x: offsetX + x * scale, y: offsetY + y * scale });
  const resolution = layer.card.resolution;

  for (const element of svg.children) {
    const tag = element.tagName.toLowerCase();
    if (["defs", "title", "desc"].includes(tag)) continue;
    const style = getComputedStyle(element);
    if (style.display === "none" || style.visibility === "hidden") continue;

    if (tag === "line") {
      const from = map(cssNumber(element.getAttribute("x1"), 0), cssNumber(element.getAttribute("y1"), 0));
      const to = map(cssNumber(element.getAttribute("x2"), 0), cssNumber(element.getAttribute("y2"), 0));
      const graphics = new PIXI.Graphics();
      const stroke = svgColor(element, "stroke", "stroke");
      const dash = svgDash(element).map((value) => value * scale);
      drawSubpaths(graphics, [[from, to]], {
        color: stroke.color,
        alpha: stroke.alpha,
        width: Math.max(0.1, cssNumber(style.strokeWidth, 1) * scale),
        cap: "round",
      }, dash);
      container.addChild(graphics);
      continue;
    }

    if (tag === "path") {
      const subpaths = parseSvgPath(element.getAttribute("d"))
        .map((points) => points.map((point) => map(point.x, point.y)));
      if (!subpaths.length) continue;
      const graphics = new PIXI.Graphics();
      const stroke = svgColor(element, "stroke", "stroke");
      const animated = element.classList.contains("animate-draw")
        || (svg.id === "factor-check" && layer.root.classList.contains("open"));
      const dash = animated ? [] : svgDash(element).map((value) => value * scale);
      const item = {
        kind: "path",
        graphics,
        subpaths,
        style: {
          color: stroke.color,
          alpha: stroke.alpha,
          width: Math.max(0.1, cssNumber(style.strokeWidth, 1) * scale),
          cap: "round",
          join: "round",
        },
        dash,
        delay: animated ? transitionDuration(style.animationDelay) : 0,
        duration: animated
          ? (svg.id === "factor-check" ? 420 : motionProfile() === "performance" ? 160 : 760)
          : 0,
      };
      if (animated) layer.svgAnimations.push(item);
      else drawSubpaths(graphics, subpaths, item.style, dash);
      container.addChild(graphics);
      continue;
    }

    if (tag === "circle") {
      const center = map(cssNumber(element.getAttribute("cx"), 0), cssNumber(element.getAttribute("cy"), 0));
      const radius = cssNumber(element.getAttribute("r"), 1) * scale;
      const graphics = new PIXI.Graphics();
      const fill = svgColor(element, "fill", "fill");
      const stroke = svgColor(element, "stroke", "stroke");
      const fillOpacity = cssNumber(style.fillOpacity, 1);
      graphics.circle(0, 0, Math.max(0.1, radius));
      if (fill.alpha > 0) graphics.fill({ color: fill.color, alpha: fill.alpha * fillOpacity });
      if (stroke.alpha > 0 && cssNumber(style.strokeWidth, 0) > 0) {
        graphics.stroke({ color: stroke.color, alpha: stroke.alpha, width: cssNumber(style.strokeWidth, 1) * scale });
      }
      graphics.position.set(center.x, center.y);
      container.addChild(graphics);
      if (element.classList.contains("graph-dot-enter")) {
        layer.svgAnimations.push({
          kind: "dot",
          graphics,
          delay: transitionDuration(style.animationDelay),
          duration: motionProfile() === "performance" ? 160 : 420,
        });
      }
      continue;
    }

    if (tag === "text") {
      const position = map(cssNumber(element.getAttribute("x"), 0), cssNumber(element.getAttribute("y"), 0));
      const anchor = element.getAttribute("text-anchor") || "start";
      const fill = svgColor(element, "fill", "fill");
      const text = createText(PIXI, element.textContent, {
        fontSize: style.fontSize,
        fontFamily: style.fontFamily,
        fontWeight: style.fontWeight,
        fontStyle: style.fontStyle,
        letterSpacing: style.letterSpacing,
        lineHeight: style.lineHeight,
        color: fill.alpha > 0 ? `rgb(${(fill.color >> 16) & 255}, ${(fill.color >> 8) & 255}, ${fill.color & 255})` : style.color,
      }, {
        resolution,
        anchorX: anchor === "middle" ? 0.5 : anchor === "end" ? 1 : 0,
        anchorY: 1,
        alpha: fill.alpha,
      });
      text.position.set(position.x, position.y);
      container.addChild(text);
      continue;
    }

    if (tag === "rect") {
      const position = map(cssNumber(element.getAttribute("x"), 0), cssNumber(element.getAttribute("y"), 0));
      const width = cssNumber(element.getAttribute("width"), 0) * scale;
      const height = cssNumber(element.getAttribute("height"), 0) * scale;
      const graphics = new PIXI.Graphics();
      const fill = svgColor(element, "fill", "fill");
      const stroke = svgColor(element, "stroke", "stroke");
      graphics.roundRect(position.x, position.y, width, height, cssNumber(element.getAttribute("rx"), 0) * scale);
      if (fill.alpha > 0) graphics.fill({ color: fill.color, alpha: fill.alpha });
      if (stroke.alpha > 0) graphics.stroke({ color: stroke.color, alpha: stroke.alpha, width: cssNumber(style.strokeWidth, 1) * scale });
      container.addChild(graphics);
    }
  }
}

function drawNode(PIXI, element, container, origin, layer, isRoot = false) {
  if (layer.options.skip && layer.options.skip(element)) return;
  if (!isRenderable(element)) return;
  const tag = element.tagName.toLowerCase();
  if (tag === "input") {
    drawInput(PIXI, element, container, origin, layer);
    return;
  }
  if (tag === "svg") {
    renderSvg(PIXI, element, container, origin, layer);
    return;
  }
  if (["script", "style", "canvas", "noscript", "template"].includes(tag)) return;

  drawElementBox(PIXI, element, container, origin);
  if (isRoot && layer.options.decorateRoot) {
    layer.options.decorateRoot(layer, container, origin, rectOf(element));
  }
  for (const node of element.childNodes) {
    if (node.nodeType === TEXT_NODE) {
      drawTextNode(PIXI, node, container, origin, layer.card.resolution);
    } else if (node.nodeType === ELEMENT_NODE) {
      if (node.classList.contains("virtual-caret")) continue;
      drawNode(PIXI, node, container, origin, layer);
    }
  }
}

class DomLayer {
  constructor(card, root, options = {}) {
    this.card = card;
    this.root = root;
    this.options = options;
    this.container = new card.pixi.Container();
    this.content = new card.pixi.Container();
    this.container.addChild(this.content);
    this.card.root.addChild(this.container);
    this.carets = [];
    this.svgAnimations = [];
    this.indicatorGraphics = null;
    this.contentKey = "";
    this.sizeKey = "";
    this.hasBuilt = false;
    this.wasVisible = false;
    this.pressScale = 1;
    this.pressTween = null;
    this.basePosition = { x: 0, y: 0 };
  }

  sync(stateKey, inputState = "") {
    const rect = rectOf(this.root);
    const shown = isRenderable(this.root, rect);
    const opacity = cssNumber(getComputedStyle(this.root).opacity, 1);
    const contentKey = [
      this.root.innerHTML,
      this.root.className,
      stateKey,
      this.options.inputState ? inputState : "",
      rect.width.toFixed(2),
    ].join("|");
    const sizeKey = `${rect.width.toFixed(2)}|${this.options.trackHeight === false ? "" : rect.height.toFixed(2)}`;
    const shouldRebuild = !this.hasBuilt
      || contentKey !== this.contentKey
      || sizeKey !== this.sizeKey
      || (shown && !this.wasVisible);
    this.contentKey = contentKey;
    this.sizeKey = sizeKey;
    this.container.visible = shown && (this.options.ignoreRootOpacity || opacity > 0.001);

    if (shouldRebuild && shown) this.rebuild(rect);
    this.wasVisible = shown;
    if (!shown) return;

    const origin = this.card.origin;
    this.basePosition = {
      x: rect.x + rect.width / 2 - origin.x,
      y: rect.y + rect.height / 2 - origin.y,
    };
    this.container.position.set(this.basePosition.x, this.basePosition.y);
    this.container.pivot.set(rect.width / 2, rect.height / 2);
    this.container.alpha = this.options.ignoreRootOpacity ? 1 : opacity;
    this.container.scale.set(this.pressScale);
  }

  rebuild(rect) {
    clearContainer(this.content);
    this.carets = [];
    this.svgAnimations = [];
    this.indicatorGraphics = null;
    drawNode(this.card.pixi, this.root, this.content, { x: rect.x, y: rect.y }, this, true);
    this.hasBuilt = true;
  }

  press(pressed) {
    if (this.pressTween) this.pressTween.cancelled = true;
    const from = this.pressScale;
    const to = pressed ? 0.95 : 1;
    this.pressTween = this.card.addTween({
      duration: 160,
      ease: easeSpring,
      onUpdate: (eased) => {
        this.pressScale = from + (to - from) * eased;
        this.container.scale.set(this.pressScale);
      },
    });
  }
}

class EquationsCardPixi {
  constructor(PIXI) {
    this.pixi = PIXI;
    this.card = document.getElementById("stage-card");
    this.active = false;
    this.app = null;
    this.canvas = null;
    this.root = null;
    this.layers = [];
    this.pressLayers = new Map();
    this.tweens = new Set();
    this.frameId = null;
    this.lastFrame = 0;
    this.origin = { x: 0, y: 0 };
    this.cardWidth = 0;
    this.cardHeight = 0;
    this.resolution = Math.min(window.devicePixelRatio || 1, 2);
    this.layoutAnimationUntil = 0;
    this.equationKey = null;
    this.equationClass = "";
    this.equationVisual = { alpha: 1, dy: 0, scale: 1 };
    this.equationTween = null;
    this.levelIndicator = null;
    this.levelIndicatorTween = null;
    this.progressValue = 0;
    this.progressTarget = 0;
    this.progressKey = null;
    this.progressTween = null;
    this.wasCorrect = false;
    this.wasSweep = false;
    this.lastSuccessAt = -1000;
    this.rimTween = null;
    this.caretInterval = null;
    this.observer = null;
    this.bound = {};
  }

  async init() {
    if (!this.card) throw new Error("The equations card is missing.");
    this.canvas = this.card.querySelector("#pixi-equations-canvas") || document.createElement("canvas");
    this.canvas.id = "pixi-equations-canvas";
    this.canvas.hidden = false;
    this.canvas.setAttribute("aria-hidden", "true");
    Object.assign(this.canvas.style, {
      position: "absolute",
      left: "0",
      top: "0",
      width: "100%",
      height: "100%",
      display: "block",
      pointerEvents: "none",
      zIndex: "2",
    });
    if (!this.canvas.isConnected) this.card.appendChild(this.canvas);

    this.app = new this.pixi.Application();
    await this.app.init({
      canvas: this.canvas,
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      resolution: this.resolution,
    });
    this.app.stop();
    this.root = new this.pixi.Container();
    this.app.stage.addChild(this.root);
    this.createLayers();
    this.resize();
    this.bindEvents();
    this.active = true;
    document.documentElement.classList.add("pixi-card");
    this.sync();
    this.render();
    this.caretInterval = setInterval(() => {
      if (!this.active) return;
      this.updateCarets();
      this.render();
    }, 500);
    return this;
  }

  createLayers() {
    const add = (name, selector, options = {}) => {
      const root = document.querySelector(selector);
      if (!root) return null;
      const layer = new DomLayer(this, root, options);
      this.layers.push(layer);
      this[name] = layer;
      if (options.press) this.pressLayers.set(root, layer);
      return layer;
    };

    this.levelLayer = add("levelLayer", "#level-segmented", {
      skip: (element) => element.classList.contains("seg-indicator"),
      decorateRoot: (layer, container) => {
        if (!layer.root.querySelector(".seg-indicator")) return;
        layer.indicatorGraphics = new this.pixi.Graphics();
        container.addChild(layer.indicatorGraphics);
      },
    });
    add("timerLayer", "#timer-pill", { trackHeight: false });
    add("indexLayer", "#eq-index");
    this.equationLayer = add("equationLayer", "#equation-display", { ignoreRootOpacity: true });
    this.factorLayer = add("factorLayer", "#factor-collapse", { trackHeight: false });
    this.graphLayer = add("graphLayer", "#parabola-collapse", { trackHeight: false });
    add("well1Layer", "#well-r1", { inputState: true });
    add("well2Layer", "#well-r2", { inputState: true });
    add("feedbackLayer", "#feedback-collapse", { trackHeight: false });
    add("hintLayer", "#btn-hint", { press: true });
    add("skipLayer", "#btn-skip", { press: true });
    add("revealLayer", "#btn-reveal", { press: true });
    add("submitLayer", "#btn-submit", { press: true });

    this.progressGraphics = new this.pixi.Graphics();
    this.root.addChild(this.progressGraphics);
    this.fxContainer = new this.pixi.Container();
    this.root.addChild(this.fxContainer);
    this.focusGraphics = new this.pixi.Graphics();
    this.root.addChild(this.focusGraphics);
  }

  bindEvents() {
    const schedule = () => this.scheduleSync();
    this.bound.schedule = schedule;
    this.bound.transition = () => {
      this.layoutAnimationUntil = performance.now() + 700;
      this.requestFrame();
    };
    this.bound.pointer = (event) => {
      const target = event.target.closest && event.target.closest("button, input, .seg-btn");
      const layer = target && this.pressLayers.get(target);
      if (layer) layer.press(event.type === "pointerdown");
      schedule();
    };
    this.bound.hover = () => schedule();
    this.bound.resize = () => schedule();
    this.bound.visibility = () => {
      if (!document.hidden) schedule();
    };

    this.card.addEventListener("transitionrun", this.bound.transition, true);
    this.card.addEventListener("transitionend", this.bound.transition, true);
    this.card.addEventListener("transitioncancel", this.bound.transition, true);
    this.card.addEventListener("pointerdown", this.bound.pointer);
    this.card.addEventListener("pointerup", this.bound.pointer);
    this.card.addEventListener("pointercancel", this.bound.pointer);
    this.card.addEventListener("pointerover", this.bound.hover);
    this.card.addEventListener("pointerout", this.bound.hover);
    this.card.addEventListener("input", schedule);
    this.card.addEventListener("focusin", schedule);
    this.card.addEventListener("focusout", schedule);
    this.card.addEventListener("keyup", schedule);
    this.card.addEventListener("select", schedule);
    this.card.addEventListener("click", schedule);
    window.addEventListener("resize", this.bound.resize, { passive: true });
    window.addEventListener("orientationchange", this.bound.resize);
    document.addEventListener("visibilitychange", this.bound.visibility);

    this.observer = new MutationObserver(schedule);
    const inner = this.card.querySelector(".stage-inner");
    if (inner) {
      this.observer.observe(inner, {
        subtree: true,
        childList: true,
        attributes: true,
        characterData: true,
      });
    }
    this.observer.observe(this.card, { attributes: true, attributeFilter: ["class"] });
    this.observer.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    this.observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme", "data-motion-quality", "data-reduced-motion"],
    });
    const progress = document.getElementById("auto-progress-fill");
    if (progress) this.observer.observe(progress, { attributes: true, attributeFilter: ["style", "class"] });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(schedule).catch(() => {});
  }

  resize() {
    if (!this.card || !this.app) return;
    const rect = rectOf(this.card);
    const width = this.card.clientWidth || rect.width;
    const height = this.card.clientHeight || rect.height;
    this.origin = { x: rect.x + this.card.clientLeft, y: rect.y + this.card.clientTop };
    if (width <= 0 || height <= 0) return;
    if (width !== this.cardWidth || height !== this.cardHeight) {
      this.cardWidth = width;
      this.cardHeight = height;
      this.app.renderer.resize(width, height);
      this.canvas.style.width = `${width}px`;
      this.canvas.style.height = `${height}px`;
    }
  }

  themeKey() {
    return [
      document.documentElement.getAttribute("data-theme") || "",
      document.documentElement.getAttribute("data-motion-quality") || "",
      document.documentElement.getAttribute("data-reduced-motion") || "",
      document.body.className,
    ].join("|");
  }

  inputState() {
    const first = document.getElementById("input-r1");
    const second = document.getElementById("input-r2");
    const active = document.activeElement;
    return [
      first ? `${first.value}|${first.selectionStart}|${first.selectionEnd}|${first.disabled}` : "",
      second ? `${second.value}|${second.selectionStart}|${second.selectionEnd}|${second.disabled}` : "",
      active && this.card.contains(active) ? active.id : "",
    ].join("|");
  }

  sync() {
    if (!this.active) return;
    this.resize();
    const themeKey = this.themeKey();
    const inputState = this.inputState();
    for (const layer of this.layers) layer.sync(themeKey, inputState);
    this.syncEquation();
    this.syncLevelIndicator();
    this.updateAllSvgAnimations(performance.now());
    this.syncAutoProgress();
    this.syncFocus();
    this.syncCardState();
    this.updateCarets();
  }

  scheduleSync() {
    if (!this.active) return;
    this.sync();
    this.render();
    this.requestFrame();
  }

  render() {
    if (this.active && this.app) this.app.render();
  }

  requestFrame() {
    if (!this.active || this.frameId !== null) return;
    this.frameId = requestAnimationFrame((time) => this.frame(time));
  }

  frame(time) {
    this.frameId = null;
    if (!this.active) return;
    const domAnimating = this.hasDomAnimations(time);
    if (domAnimating) this.sync();
    const tweensActive = this.updateTweens(time);
    const svgActive = this.updateAllSvgAnimations(time);
    this.render();
    if (domAnimating || tweensActive || svgActive || this.layoutAnimationUntil > time) {
      this.requestFrame();
    }
  }

  hasDomAnimations(time = performance.now()) {
    if (this.layoutAnimationUntil > time) return true;
    if (typeof this.card.getAnimations !== "function") return false;
    try {
      return this.card.getAnimations({ subtree: true })
        .some((animation) => animation.playState === "running");
    } catch (_error) {
      return false;
    }
  }

  addTween({ duration = 300, delay = 0, ease = easeOutCubic, onUpdate, onComplete }) {
    const tween = {
      start: performance.now() + delay,
      duration: Math.max(1, duration),
      ease,
      onUpdate,
      onComplete,
      cancelled: false,
    };
    this.tweens.add(tween);
    this.requestFrame();
    return tween;
  }

  updateTweens(time) {
    let active = false;
    for (const tween of [...this.tweens]) {
      if (tween.cancelled) {
        this.tweens.delete(tween);
        continue;
      }
      if (time < tween.start) {
        active = true;
        continue;
      }
      const progress = clamp01((time - tween.start) / tween.duration);
      tween.onUpdate(tween.ease(progress), progress);
      if (progress >= 1) {
        this.tweens.delete(tween);
        if (tween.onComplete) tween.onComplete();
      } else {
        active = true;
      }
    }
    return active;
  }

  syncEquation() {
    const layer = this.equationLayer;
    if (!layer) return;
    const className = layer.root.className;
    const key = `${className}|${layer.root.innerHTML}`;
    if (key === this.equationKey) {
      this.applyEquationVisual();
      return;
    }
    const previousClass = this.equationKey === null ? null : this.equationClass;
    this.equationKey = key;
    this.equationClass = className;

    if (previousClass === null) {
      this.equationVisual = { alpha: 1, dy: 0, scale: 1 };
    } else if (className.includes("exit")) {
      const profile = motionProfile();
      this.animateEquation(
        { alpha: 0, dy: -14, scale: 0.98 },
        profile === "performance" ? 90 : profile === "balanced" ? 120 : 150
      );
    } else if (className.includes("enter-prep")) {
      if (this.equationTween) this.equationTween.cancelled = true;
      this.equationVisual = { alpha: 0, dy: 14, scale: 0.98 };
    } else if (previousClass.includes("exit") || previousClass.includes("enter-prep")) {
      this.animateEquation({ alpha: 1, dy: 0, scale: 1 }, motionProfile() === "performance" ? 160 : 280);
    } else {
      this.equationVisual = { alpha: 1, dy: 0, scale: 1 };
    }
    this.applyEquationVisual();
  }

  animateEquation(target, duration) {
    if (this.equationTween) this.equationTween.cancelled = true;
    const from = { ...this.equationVisual };
    if (reducedMotion()) {
      this.equationVisual = target;
      this.applyEquationVisual();
      return;
    }
    this.equationTween = this.addTween({
      duration,
      ease: easeSpring,
      onUpdate: (eased) => {
        this.equationVisual = {
          alpha: from.alpha + (target.alpha - from.alpha) * eased,
          dy: from.dy + (target.dy - from.dy) * eased,
          scale: from.scale + (target.scale - from.scale) * eased,
        };
        this.applyEquationVisual();
      },
    });
  }

  applyEquationVisual() {
    const layer = this.equationLayer;
    if (!layer) return;
    const visual = this.equationVisual;
    layer.container.alpha = visual.alpha;
    layer.container.position.set(layer.basePosition.x, layer.basePosition.y + visual.dy);
    layer.container.scale.set(visual.scale);
  }

  syncLevelIndicator() {
    const layer = this.levelLayer;
    if (!layer || !layer.indicatorGraphics) return;
    const active = layer.root.querySelector(".seg-btn.active, .seg-btn[aria-pressed='true']");
    const indicator = layer.root.querySelector(".seg-indicator");
    if (!active || !indicator) return;
    const rootRect = rectOf(layer.root);
    const activeRect = rectOf(active);
    const target = {
      level: active.dataset.level || active.textContent,
      x: activeRect.x - rootRect.x,
      width: activeRect.width,
    };
    const previous = this.levelIndicator;
    if (!previous || previous.level !== target.level) {
      const fromX = previous ? previous.x : target.x;
      const fromWidth = previous ? previous.width : target.width;
      this.levelIndicator = {
        ...target,
        x: fromX,
        width: fromWidth,
        targetX: target.x,
        targetWidth: target.width,
      };
      if (this.levelIndicatorTween) this.levelIndicatorTween.cancelled = true;
      this.levelIndicatorTween = null;
      if (!previous || reducedMotion()) {
        this.levelIndicator.x = target.x;
        this.levelIndicator.width = target.width;
      } else {
        this.levelIndicatorTween = this.addTween({
          duration: motionProfile() === "performance" ? 160 : 340,
          ease: easeSpring,
          onUpdate: (eased) => {
            const state = this.levelIndicator;
            if (!state) return;
            state.x = fromX + (state.targetX - fromX) * eased;
            state.width = fromWidth + (state.targetWidth - fromWidth) * eased;
            this.drawLevelIndicator();
          },
          onComplete: () => {
            this.levelIndicatorTween = null;
          },
        });
      }
    } else {
      previous.targetX = target.x;
      previous.targetWidth = target.width;
      if (!this.levelIndicatorTween || this.levelIndicatorTween.cancelled) {
        previous.x = target.x;
        previous.width = target.width;
      }
    }
    this.drawLevelIndicator();
  }

  drawLevelIndicator() {
    const layer = this.levelLayer;
    const state = this.levelIndicator;
    if (!layer || !layer.indicatorGraphics || !state) return;
    const indicator = layer.root.querySelector(".seg-indicator");
    if (!indicator) return;
    const rootRect = rectOf(layer.root);
    const indicatorRect = rectOf(indicator);
    const style = getComputedStyle(indicator);
    const fill = parseCssColor(style.backgroundColor);
    const border = parseCssColor(style.borderTopColor);
    const radius = Math.min(cssNumber(style.borderTopLeftRadius, 999), state.width / 2);
    const graphics = layer.indicatorGraphics;
    graphics.clear();
    graphics.roundRect(
      state.x,
      indicatorRect.y - rootRect.y,
      Math.max(0, state.width),
      indicatorRect.height,
      radius
    ).fill({ color: fill.color, alpha: fill.alpha });
    if (border.alpha > 0) {
      graphics.roundRect(
        state.x + 0.5,
        indicatorRect.y - rootRect.y + 0.5,
        Math.max(0, state.width - 1),
        Math.max(0, indicatorRect.height - 1),
        radius
      ).stroke({ color: border.color, alpha: border.alpha, width: 1 });
    }
  }

  updateAllSvgAnimations(time) {
    let active = false;
    for (const layer of this.layers) active = this.updateSvgAnimations(layer, time) || active;
    return active;
  }

  updateSvgAnimations(layer, time) {
    if (!layer.svgAnimations.length) return false;
    if (layer.svgAnimationKey !== layer.contentKey) {
      layer.svgAnimationKey = layer.contentKey;
      layer.svgAnimationStart = time;
    }
    const reduce = reducedMotion();
    let active = false;
    for (const item of layer.svgAnimations) {
      const progress = reduce || item.duration <= 0
        ? 1
        : clamp01((time - layer.svgAnimationStart - item.delay) / item.duration);
      if (progress < 1) active = true;
      if (item.kind === "path") {
        item.graphics.clear();
        const eased = easeOutCubic(progress);
        drawSubpaths(item.graphics, partialSubpaths(item.subpaths, eased), item.style, item.dash);
      } else if (item.kind === "dot") {
        const eased = easeSpring(progress);
        item.graphics.scale.set(Math.max(0, eased));
        item.graphics.alpha = clamp01(progress * 1.5);
      }
    }
    return active;
  }

  syncAutoProgress() {
    const fill = document.getElementById("auto-progress-fill");
    if (!fill || !this.progressGraphics) return;
    const target = clamp01(scaleFromTransform(fill.style.transform || getComputedStyle(fill).transform));
    const transition = fill.style.transition || "";
    const key = `${target}|${transition}`;
    if (key === this.progressKey) {
      this.drawAutoProgress();
      return;
    }
    this.progressKey = key;
    const duration = transitionDuration(transition);
    if (this.progressTween) this.progressTween.cancelled = true;
    if (duration <= 0 || reducedMotion()) {
      this.progressValue = target;
      this.progressTarget = target;
      this.drawAutoProgress();
      return;
    }
    const from = this.progressValue;
    this.progressTarget = target;
    this.progressTween = this.addTween({
      duration,
      ease: (value) => value,
      onUpdate: (eased) => {
        this.progressValue = from + (target - from) * eased;
        this.drawAutoProgress();
      },
    });
  }

  drawAutoProgress() {
    if (!this.progressGraphics) return;
    const graphics = this.progressGraphics;
    graphics.clear();
    const width = this.cardWidth * clamp01(this.progressValue);
    if (width <= 0 || this.cardHeight <= 0) return;
    const success = parseCssColor(getComputedStyle(document.documentElement).getPropertyValue("--success"));
    const accent = parseCssColor(getComputedStyle(document.documentElement).getPropertyValue("--accent"));
    const y = this.cardHeight - 2.5;
    graphics.rect(0, y, width, 2.5).fill({ color: success.color, alpha: success.alpha });
    if (width > 24) {
      graphics.rect(width - 24, y, 24, 2.5).fill({ color: accent.color, alpha: accent.alpha });
    }
  }

  syncFocus() {
    if (!this.focusGraphics) return;
    const graphics = this.focusGraphics;
    graphics.clear();
    const active = document.activeElement;
    if (!active || !this.card.contains(active) || !active.matches("button, .seg-btn")) return;
    let focusVisible = true;
    try {
      focusVisible = active.matches(":focus-visible");
    } catch (_error) {}
    if (!focusVisible) return;
    const rect = localRect(rectOf(active), this.origin);
    const accent = parseCssColor(getComputedStyle(document.documentElement).getPropertyValue("--accent"));
    graphics.roundRect(rect.x - 2, rect.y - 2, rect.width + 4, rect.height + 4, 999)
      .stroke({ color: accent.color, alpha: accent.alpha, width: 2 });
  }

  updateCarets() {
    const now = performance.now();
    const phase = now % 1050 < 525;
    for (const layer of this.layers) {
      for (const caret of layer.carets) {
        const { input, well, graphics } = caret;
        const nativeFocus = document.activeElement === input;
        const customFocus = document.body.classList.contains("keypad-active")
          && well && well.classList.contains("focused");
        graphics.alpha = !input.disabled && (nativeFocus || customFocus) && phase ? 1 : 0;
      }
    }
  }

  syncCardState() {
    const correct = this.card.classList.contains("state-correct");
    if (correct && !this.wasCorrect) this.playSuccess();
    this.wasCorrect = correct;
    const sweep = this.card.classList.contains("sweep-play");
    if (sweep && !this.wasSweep) this.playRim();
    this.wasSweep = sweep;
  }

  isActive() {
    return this.active && document.documentElement.classList.contains("pixi-card");
  }

  triggerSuccess() {
    if (!this.isActive()) return;
    this.playSuccess();
    this.playRim();
  }

  playSuccess() {
    if (!this.isActive() || reducedMotion()) return;
    const now = performance.now();
    if (now - this.lastSuccessAt < 120) return;
    this.lastSuccessAt = now;
    const success = parseCssColor(getComputedStyle(document.documentElement).getPropertyValue("--success"));
    const ink = parseCssColor(getComputedStyle(document.documentElement).getPropertyValue("--ink"));
    const center = { x: this.cardWidth / 2, y: this.cardHeight * 0.38 };
    const count = window.VietaaMotion && typeof window.VietaaMotion.getParticleBudget === "function"
      ? window.VietaaMotion.getParticleBudget("success")
      : 8;

    const ring = new this.pixi.Graphics();
    ring.circle(0, 0, 28).stroke({ color: success.color, alpha: 0.75, width: 1.5 });
    ring.position.set(center.x, center.y);
    this.fxContainer.addChild(ring);
    this.addTween({
      duration: 680,
      ease: easeOutCubic,
      onUpdate: (eased) => {
        ring.scale.set(0.45 + eased * 2.95);
        ring.alpha = 0.75 * (1 - eased);
      },
      onComplete: () => ring.destroy(),
    });

    for (let index = 0; index < count; index += 1) {
      const particle = new this.pixi.Graphics();
      const alternate = index % 3 === 0;
      const color = alternate ? ink : success;
      particle.circle(0, 0, alternate ? 1.5 : 2).fill({ color: color.color, alpha: color.alpha });
      particle.position.set(center.x, center.y);
      this.fxContainer.addChild(particle);
      const angle = (Math.PI * 2 * index) / Math.max(1, count) + (Math.random() - 0.5) * 0.25;
      const distance = 54 + Math.random() * 68;
      const dx = Math.cos(angle) * distance;
      const dy = Math.sin(angle) * distance * 0.72;
      const duration = 580 + Math.random() * 200;
      this.addTween({
        duration,
        ease: easeOutCubic,
        onUpdate: (eased) => {
          particle.position.set(center.x + dx * eased, center.y + dy * eased);
          particle.scale.set(1 - eased * 0.8);
          particle.alpha = 0.9 * (1 - eased);
        },
        onComplete: () => particle.destroy(),
      });
    }
  }

  playRim() {
    if (!this.isActive() || reducedMotion() || !this.cardWidth || !this.cardHeight) return;
    if (this.rimTween && !this.rimTween.cancelled) return;
    const success = parseCssColor(getComputedStyle(document.documentElement).getPropertyValue("--success"));
    const radius = cssNumber(getComputedStyle(this.card).borderTopLeftRadius, 30);
    const rim = new this.pixi.Graphics();
    rim.roundRect(1, 1, this.cardWidth - 2, this.cardHeight - 2, radius)
      .stroke({ color: success.color, alpha: 0.55, width: 1.5 });
    this.fxContainer.addChild(rim);
    this.rimTween = this.addTween({
      duration: 620,
      ease: (value) => value,
      onUpdate: (_eased, progress) => {
        rim.alpha = progress < 0.25 ? progress / 0.25 : 1 - (progress - 0.25) / 0.75;
      },
      onComplete: () => {
        rim.destroy();
        this.rimTween = null;
      },
    });
  }

  destroy() {
    this.active = false;
    if (this.frameId !== null) cancelAnimationFrame(this.frameId);
    this.frameId = null;
    if (this.caretInterval) clearInterval(this.caretInterval);
    this.caretInterval = null;
    if (this.observer) this.observer.disconnect();
    if (this.bound.transition) {
      this.card.removeEventListener("transitionrun", this.bound.transition, true);
      this.card.removeEventListener("transitionend", this.bound.transition, true);
      this.card.removeEventListener("transitioncancel", this.bound.transition, true);
    }
    if (this.bound.pointer) {
      this.card.removeEventListener("pointerdown", this.bound.pointer);
      this.card.removeEventListener("pointerup", this.bound.pointer);
      this.card.removeEventListener("pointercancel", this.bound.pointer);
    }
    if (this.bound.hover) {
      this.card.removeEventListener("pointerover", this.bound.hover);
      this.card.removeEventListener("pointerout", this.bound.hover);
    }
    if (this.bound.schedule) {
      this.card.removeEventListener("input", this.bound.schedule);
      this.card.removeEventListener("focusin", this.bound.schedule);
      this.card.removeEventListener("focusout", this.bound.schedule);
      this.card.removeEventListener("keyup", this.bound.schedule);
      this.card.removeEventListener("select", this.bound.schedule);
      this.card.removeEventListener("click", this.bound.schedule);
    }
    if (this.bound.resize) {
      window.removeEventListener("resize", this.bound.resize);
      window.removeEventListener("orientationchange", this.bound.resize);
    }
    if (this.bound.visibility) document.removeEventListener("visibilitychange", this.bound.visibility);
    document.documentElement.classList.remove("pixi-card");
    if (window.VietaaEquationsCardPixi === this) delete window.VietaaEquationsCardPixi;
    try {
      if (this.app) this.app.destroy(true, { children: true });
    } catch (_error) {
      // A failed WebGL initialization may not have a destroyable renderer.
    }
    if (this.canvas) this.canvas.remove();
  }
}

let runtimePromise = null;
let controller = null;

function loadPixiRuntime() {
  if (window.PIXI && window.PIXI.Application) return Promise.resolve(window.PIXI);
  if (runtimePromise) return runtimePromise;
  runtimePromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = PIXI_RUNTIME_URL;
    script.async = true;
    script.dataset.vietaaPixiRuntime = "true";
    script.onload = () => {
      if (window.PIXI && window.PIXI.Application) resolve(window.PIXI);
      else reject(new Error("The local PixiJS runtime did not expose its API."));
    };
    script.onerror = () => reject(new Error("Unable to load the local PixiJS runtime."));
    document.head.appendChild(script);
  });
  return runtimePromise;
}

async function boot() {
  if (!document.getElementById("stage-card")) return;
  const PIXI = await loadPixiRuntime();
  controller = new EquationsCardPixi(PIXI);
  await controller.init();
  window.VietaaEquationsCardPixi = controller;
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  const start = () => {
    boot().catch((error) => {
      window.__pixiCardError = String((error && error.stack) || error);
      console.error("[vietaa] Equations card PixiJS renderer unavailable; using DOM UI.", error);
      if (controller) controller.destroy();
      document.documentElement.classList.remove("pixi-card");
      document.getElementById("pixi-equations-canvas")?.remove();
    });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
}
