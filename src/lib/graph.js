import { shortPaperTitle } from './titles.js';
import { t, getLanguage } from './i18n.js';

/** A view of explicitly saved reading contexts. This module never reads a page,
 * opens a tab, or writes to storage. Each entry remains a separate graph node. */
function siteName(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}
export function createTrailGraph(host, { onSelectEntry = () => {}, onSelectConcept = () => {} } = {}) {
  const SVG = 'http://www.w3.org/2000/svg';
  const markerId = `trail-arrow-${crypto.randomUUID()}`;
  const nodeWidth = 144, nodeHeight = 54;
  const root = document.createElement('div');
  root.className = 'trail-graph';
  const header = document.createElement('div');
  header.className = 'trail-graph-header';
  const heading = document.createElement('div');
  heading.className = 'trail-graph-heading';
  const title = document.createElement('span');
  title.textContent = t('知识图谱');
  const count = document.createElement('span');
  count.className = 'trail-graph-count';
  heading.append(title, count);
  const tools = document.createElement('div');
  tools.className = 'trail-graph-tools';
  tools.setAttribute('role', 'group');
  tools.setAttribute('aria-label', t('图谱视图'));
  const makeButton = (label, text, action, handler) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'trail-graph-control';
    button.textContent = t(text);
    button.title = t(label);
    button.setAttribute('aria-label', t(label));
    button.dataset.graphAction = action;
    button.addEventListener('click', handler);
    tools.append(button);
    return button;
  };
  const zoomOut = makeButton('缩小图谱', '−', 'zoom-out', () => zoom(1 / 1.3));
  const zoomIn = makeButton('放大图谱', '+', 'zoom-in', () => zoom(1.3));
  const fitButton = makeButton('适应：先显示当前一步附近，再按显示整个图谱', '适应', 'fit', () => fit(true));
  header.append(heading, tools);
  const frame = document.createElement('div');
  frame.className = 'trail-graph-frame';
  const element = (name, attributes = {}, text) => {
    const result = document.createElementNS(SVG, name);
    for (const [key, value] of Object.entries(attributes)) result.setAttribute(key, String(value));
    if (text !== undefined) result.textContent = text;
    return result;
  };
  const canvas = element('svg', { class: 'trail-graph-canvas', role: 'group', 'aria-label': t('阅读轨迹与概念图谱'), tabindex: '0' });
  const defs = element('defs');
  const marker = element('marker', { id: markerId, viewBox: '0 0 8 8', refX: 7, refY: 4, markerWidth: 6, markerHeight: 6, orient: 'auto', markerUnits: 'strokeWidth' });
  marker.append(element('path', { d: 'M 0 0 L 8 4 L 0 8 z', class: 'trail-graph-arrow' }));
  defs.append(marker);
  const viewport = element('g', { class: 'trail-graph-viewport' });
  canvas.append(defs, viewport);
  const empty = document.createElement('div');
  empty.className = 'trail-graph-empty';
  empty.textContent = t('添加一条线索后，在这里看见联系。');
  const legend = document.createElement('div');
  legend.className = 'trail-graph-legend';
  const documentLegend = document.createElement('span');
  documentLegend.className = 'trail-graph-legend-document';
  documentLegend.textContent = t('文献');
  const conceptLegend = document.createElement('span');
  conceptLegend.className = 'trail-graph-legend-concept';
  conceptLegend.textContent = t('触发点');
  const hint = document.createElement('span');
  hint.className = 'trail-graph-hint';
  hint.textContent = t('拖动平移 · 滚轮缩放');
  legend.append(documentLegend, conceptLegend, hint);
  frame.append(canvas, empty, legend);
  root.append(header, frame);
  host.replaceChildren(root);

  let entries = [], documents = new Map(), concepts = new Map(), usedConcepts = [], conceptEntries = new Map();
  let layout = null, membership = '', contents = '', selectedEntryId = '', selectedConceptId = '';
  let translation = { x: 0, y: 0 }, scale = 1, fitScale = 1, pointer = null, destroyed = false;
  let entryElements = new Map(), conceptElements = new Map(), edges = [];
  const splitTransitions = new Set();
  let lastSize = { width: 0, height: 0 };
  const size = () => ({ width: frame.clientWidth || host.clientWidth || 360, height: frame.clientHeight || 240 });
  const transform = () => {
    viewport.setAttribute('transform', `translate(${translation.x.toFixed(3)} ${translation.y.toFixed(3)}) scale(${scale.toFixed(6)})`);
    root.dataset.zoom = scale.toFixed(4);
    zoomOut.disabled = !layout || scale <= Math.min(fitScale, .18) * .8;
    zoomIn.disabled = !layout || scale >= 3;
  };
  function zoom(factor, point) {
    if (!layout || destroyed) return;
    fitStage = '';
    const { width, height } = size();
    const pivot = point || { x: width / 2, y: height / 2 };
    const next = Math.max(Math.min(fitScale, .18) * .75, Math.min(3, scale * factor));
    const ratio = next / scale;
    translation = { x: pivot.x - (pivot.x - translation.x) * ratio, y: pivot.y - (pivot.y - translation.y) * ratio };
    scale = next;
    transform();
  }
  // The whole map at once; with animate, the view glides there.
  function fitView() {
    const { width, height } = size();
    const availableHeight = Math.max(70, height - 32);
    fitScale = Math.min(1.12, Math.max(1, width - 24) / layout.width, Math.max(1, availableHeight - 14) / layout.height);
    return { scale: fitScale, translation: { x: (width - layout.width * fitScale) / 2 - layout.minX * fitScale, y: (availableHeight - layout.height * fitScale) / 2 + 4 - layout.minY * fitScale } };
  }
  // Fit: the whole map when it stays readable. A map too big for that first fits a box around the step in focus
  // (its parent, children, siblings, grandparent, as many as fit readably); pressing Fit again shows the whole map.
  let fitStage = '';
  function fit(animate = false) {
    if (!layout || destroyed) return;
    const whole = fitView();
    lastSize = size();
    if (whole.scale >= READABLE || fitStage === 'focus') { fitStage = 'whole'; moveTo(whole, animate); return; }
    fitStage = 'focus';
    moveTo(focusView() || whole, animate);
  }
  const parentOf = id => layout.effectiveParents?.get?.(id) ?? entries.find(entry => entry.id === id)?.parentId ?? null;
  const childrenOf = id => entries.filter(entry => entry.id !== id && parentOf(entry.id) === id).map(entry => entry.id);
  const latestEntryId = () => entries.reduce((latest, entry) => String(entry.createdAt || '') >= String(latest.createdAt || '') ? entry : latest, entries[0])?.id;
  function focusView() {
    const focus = selectedEntryId && layout.positions.has(selectedEntryId) ? selectedEntryId : latestEntryId();
    if (!focus) return null;
    const { width, height } = size(), margin = 16;
    const parent = parentOf(focus), grandparent = parent && parentOf(parent);
    const order = [focus, parent, ...childrenOf(focus), ...(parent ? childrenOf(parent) : []), grandparent].filter((id, index, all) => id && layout.positions.has(id) && all.indexOf(id) === index);
    let box = null;
    for (const id of order) {
      const at = layout.positions.get(id), next = box ? { left: Math.min(box.left, at.x), top: Math.min(box.top, at.y), right: Math.max(box.right, at.x + nodeWidth), bottom: Math.max(box.bottom, at.y + nodeHeight) } : { left: at.x, top: at.y, right: at.x + nodeWidth, bottom: at.y + nodeHeight };
      if (box && ((next.right - next.left) * READABLE > width - margin * 2 || (next.bottom - next.top) * READABLE > height - margin * 2)) continue;
      box = next;
    }
    const nextScale = Math.max(READABLE, Math.min(1.12, (width - margin * 2) / (box.right - box.left), (height - margin * 2) / (box.bottom - box.top)));
    return { scale: nextScale, translation: { x: width / 2 - (box.left + box.right) / 2 * nextScale, y: height / 2 - (box.top + box.bottom) / 2 * nextScale } };
  }
  // Text stays readable: automatic views never go below this zoom. A larger map follows the step in focus instead
  // of shrinking to fit.
  const READABLE = .9;
  let motion = null, motionEnds = null;
  const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  function moveTo(view, animate) {
    if (motion) cancelAnimationFrame(motion);
    motion = null;
    if (!animate || reducedMotion()) { scale = view.scale; translation = { ...view.translation }; transform(); return; }
    const from = { scale, x: translation.x, y: translation.y }, started = performance.now(), duration = 450;
    // Kept so a resize of the frame during the glide can move both ends with it.
    motionEnds = { from, to: { scale: view.scale, translation: { ...view.translation } } };
    const step = now => {
      const progress = Math.min(1, (now - started) / duration), eased = 1 - Math.pow(1 - progress, 3), to = motionEnds.to;
      scale = from.scale + (to.scale - from.scale) * eased;
      translation = { x: from.x + (to.translation.x - from.x) * eased, y: from.y + (to.translation.y - from.y) * eased };
      transform();
      motion = progress < 1 && !destroyed ? requestAnimationFrame(step) : null;
    };
    motion = requestAnimationFrame(step);
  }
  const stopMotion = () => { if (motion) cancelAnimationFrame(motion); motion = null; };
  /** A view on one step: readable, the step fully shown, leaning towards its parent so the previous step shows too. */
  function viewOn(entryId, keepScale = false) {
    const position = layout?.positions.get(entryId);
    if (!position) return null;
    // The legend under the map is hidden, so the whole frame height is usable.
    const { width, height } = size(), availableHeight = Math.max(70, height);
    const nextScale = keepScale && scale >= READABLE ? scale : Math.max(READABLE, Math.min(1.12, fitScale));
    const center = { x: position.x + nodeWidth / 2, y: position.y + nodeHeight / 2 };
    const parentId = layout.effectiveParents?.get?.(entryId) ?? entries.find(entry => entry.id === entryId)?.parentId;
    const parent = parentId && layout.positions.get(parentId);
    // Both the step and its parent when they fit together; otherwise lean towards the step.
    const pair = parent && { left: Math.min(position.x, parent.x), top: Math.min(position.y, parent.y), right: Math.max(position.x, parent.x) + nodeWidth, bottom: Math.max(position.y, parent.y) + nodeHeight };
    const together = pair && (pair.right - pair.left) * nextScale <= width - 20 && (pair.bottom - pair.top) * nextScale <= availableHeight - 16;
    const anchor = together ? { x: (pair.left + pair.right) / 2, y: (pair.top + pair.bottom) / 2 } : parent ? { x: center.x * .65 + (parent.x + nodeWidth / 2) * .35, y: center.y * .65 + (parent.y + nodeHeight / 2) * .35 } : center;
    const next = { x: width / 2 - anchor.x * nextScale, y: availableHeight / 2 - anchor.y * nextScale };
    // Keep the step itself inside the frame.
    const margin = 14, left = next.x + position.x * nextScale, top = next.y + position.y * nextScale, right = left + nodeWidth * nextScale, bottom = top + nodeHeight * nextScale;
    if (left < margin) next.x += margin - left; else if (right > width - margin) next.x -= right - (width - margin);
    if (top < margin) next.y += margin - top; else if (bottom > availableHeight - margin) next.y -= bottom - (availableHeight - margin);
    return { scale: nextScale, translation: next };
  }
  function onScreen(entryId) {
    const position = layout?.positions.get(entryId);
    if (!position) return true;
    const { width, height } = size(), left = translation.x + position.x * scale, top = translation.y + position.y * scale;
    return left >= 0 && top >= 0 && left + nodeWidth * scale <= width && top + nodeHeight * scale <= height - 30;
  }
  /** Steps just added fade in and their lines draw in. */
  function markEntering(ids) {
    if (reducedMotion()) return;
    for (const id of ids) {
      entryElements.get(id)?.classList.add('is-entering');
      for (const edge of viewport.querySelectorAll(`[data-target-entry-id="${CSS.escape(id)}"]`)) { edge.setAttribute('pathLength', '1'); edge.classList.add('is-entering'); }
    }
    setTimeout(() => { for (const node of viewport.querySelectorAll('.is-entering')) { node.classList.remove('is-entering'); if (node.tagName === 'path') node.removeAttribute('pathLength'); } }, 1200);
  }
  let knownIds = new Set();
  const compact = value => String(value || '').replace(/\s+/g, ' ').trim();
  const measuringContext = document.createElement('canvas').getContext('2d');
  const lineCache = new Map();
  function lines(value, width, fontSize = 10.5, maximum = 2) {
    const text = compact(value), key = `${getLanguage()}:${width}:${fontSize}:${maximum}:${text}`;
    if (lineCache.has(key)) return lineCache.get(key);
    const result = [];
    measuringContext.font = `500 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif`;
    const measure = text => measuringContext.measureText(text).width;
    let line = '';
    const chars = Array.from(text);
    for (let index = 0; index < chars.length; index++) {
      const char = chars[index];
      if (measure(line + char) > width && line) {
        const wordBoundary = maximum > 1 ? line.lastIndexOf(' ') : -1;
        if (wordBoundary > 0 && measure(line.slice(0, wordBoundary)) >= width * .35) {
          result.push(line.slice(0, wordBoundary).trim());
          line = line.slice(wordBoundary + 1);
        } else { result.push(line.trim()); line = ''; }
        if (result.length === maximum) {
          let last = Array.from(result[maximum - 1].replace(/[\s,.;:，。；：-]+$/, ''));
          while (last.length && measure(last.join('') + '…') > width) last.pop();
          result[maximum - 1] = last.join('') + '…';
          lineCache.set(key, result);
          return result;
        }
      }
      line += char;
    }
    if (line.trim()) result.push(line.trim());
    if (!result.length) result.push(t('未命名'));
    lineCache.set(key, result);
    return result;
  }
  function citationLine(value) {
    const label = compact(value), width = nodeWidth - 22, shortened = lines(label, width, 10.3, 1)[0];
    const ending = label.match(/\(?\b(?:1[5-9]|20|21)\d{2}[a-z]?\)?[\].)]*$/i)?.[0];
    if (!shortened.endsWith('…') || !ending) return shortened;
    measuringContext.font = '500 9.3px -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif';
    const prefix = Array.from(label.slice(0, -ending.length).trim().replace(/[,;]+$/, ''));
    while (prefix.length && measuringContext.measureText(`${prefix.join('')}… ${ending}`).width > width) prefix.pop();
    return `${prefix.join('').trim()}… ${ending}`;
  }
  const articleDomain = article => {
    try { return new URL(article?.url).hostname.replace(/^www\./, ''); } catch { return ''; }
  };
  function calculateLayout() {
    const byId = new Map(entries.map(entry => [entry.id, entry]));
    const children = new Map(entries.map(entry => [entry.id, []]));
    const roots = [];
    entries.forEach(entry => {
      if (entry.parentId && entry.parentId !== entry.id && byId.has(entry.parentId)) children.get(entry.parentId).push(entry.id);
      else roots.push(entry.id);
    });
    // Build a forest iteratively. Defensive handling also keeps malformed cycles
    // from hanging a view, though the library model rejects them when importing.
    const visited = new Set(), depths = new Map(), actualChildren = new Map(entries.map(entry => [entry.id, []])), effectiveParents = new Map();
    const forestRoots = [];
    const walkRoot = id => {
      if (visited.has(id)) return;
      forestRoots.push(id); visited.add(id); depths.set(id, 0);
      const queue = [id];
      for (let cursor = 0; cursor < queue.length; cursor++) {
        const parentId = queue[cursor];
        for (const childId of children.get(parentId) || []) {
          if (visited.has(childId)) continue;
          visited.add(childId); depths.set(childId, depths.get(parentId) + 1);
          actualChildren.get(parentId).push(childId); effectiveParents.set(childId, parentId); queue.push(childId);
        }
      }
    };
    roots.forEach(walkRoot); entries.forEach(entry => walkRoot(entry.id));
    const subtreeWidths = new Map();
    const positions = new Map();
    for (const rootId of forestRoots) {
      const stack = [[rootId, false]];
      while (stack.length) {
        const [id, returning] = stack.pop(), childIds = actualChildren.get(id);
        if (!returning && childIds.length) {
          stack.push([id, true]);
          for (let index = childIds.length - 1; index >= 0; index--) stack.push([childIds[index], false]);
        } else {
          const attachedCount = [...new Set(byId.get(id).conceptIds || [])].filter(conceptId => concepts.has(conceptId)).length;
          const triggerWidth = effectiveParents.has(id) && splitTransitions.has(id) && attachedCount > 1 ? attachedCount * 112 + (attachedCount - 1) * 14 : 112;
          const ownWidth = Math.max(nodeWidth, triggerWidth);
          const childrenWidth = childIds.reduce((sum, childId) => sum + subtreeWidths.get(childId), 0) + Math.max(0, childIds.length - 1) * 24;
          subtreeWidths.set(id, Math.max(ownWidth, childrenWidth));
        }
      }
    }
    let left = 24;
    for (const rootId of forestRoots) {
      const stack = [[rootId, left]];
      while (stack.length) {
        const [id, start] = stack.pop(), childIds = actualChildren.get(id), width = subtreeWidths.get(id);
        positions.set(id, { x: start + (width - nodeWidth) / 2, y: 24 + depths.get(id) * 160 });
        const childrenWidth = childIds.reduce((sum, childId) => sum + subtreeWidths.get(childId), 0) + Math.max(0, childIds.length - 1) * 24;
        let childLeft = start + (width - childrenWidth) / 2;
        for (const childId of childIds) { stack.push([childId, childLeft]); childLeft += subtreeWidths.get(childId) + 24; }
      }
      left += subtreeWidths.get(rootId) + 32;
    }
    let docRight = 24 + nodeWidth, docBottom = 24 + nodeHeight;
    for (const position of positions.values()) {
      docRight = Math.max(docRight, position.x + nodeWidth);
      docBottom = Math.max(docBottom, position.y + nodeHeight);
    }
    const triggers = new Map();
    for (const [entryId, parentId] of effectiveParents) {
      const entry = byId.get(entryId), child = positions.get(entryId), parent = positions.get(parentId);
      const attached = [...new Set(entry.conceptIds || [])].map(id => concepts.get(id)).filter(Boolean);
      const split = splitTransitions.has(entryId) && attached.length > 1;
      const height = split ? 58 : attached.length ? 10 + Math.min(2, attached.length) * 26 + (attached.length > 1 ? 18 : 0) : 34;
      const width = split ? attached.length * 112 + (attached.length - 1) * 14 : 112;
      // A trigger belongs to one traversal. Repeated concepts intentionally
      // appear on each relevant transition instead of becoming a global hub.
      const x = child.x + (nodeWidth - width) / 2;
      triggers.set(entryId, { x, y: (parent.y + nodeHeight + child.y - height) / 2, width, height, concepts: attached, split });
      docRight = Math.max(docRight, x + width);
    }
    return { positions, triggers, effectiveParents, minX: 12, minY: 12, width: docRight + 12, height: docBottom + 8 };
  }
  function selectionClasses() {
    entryElements.forEach((node, id) => {
      node.classList.toggle('is-selected', id === selectedEntryId);
      node.setAttribute('aria-pressed', String(id === selectedEntryId));
    });
    conceptElements.forEach(node => {
      node.classList.toggle('is-selected', node.dataset.conceptId === selectedConceptId);
      node.setAttribute('aria-pressed', String(node.dataset.conceptId === selectedConceptId));
    });
    if (!viewport.contains(document.activeElement)) rove();
  }
  function highlight(entryId, conceptId) {
    const linkedEntries = conceptId ? new Set((conceptEntries.get(conceptId) || []).map(entry => entry.id)) : null;
    const linkedConcepts = entryId ? new Set(entries.find(entry => entry.id === entryId)?.conceptIds || []) : null;
    root.classList.toggle('is-highlighting', Boolean(entryId || conceptId));
    for (const edge of edges) edge.node.classList.toggle('is-linked', Boolean((entryId && (edge.entryId === entryId || edge.parentId === entryId)) || (conceptId && edge.conceptIds?.includes(conceptId))));
    entryElements.forEach((node, id) => node.classList.toggle('is-linked', id === entryId || Boolean(linkedEntries?.has(id))));
    conceptElements.forEach(node => node.classList.toggle('is-linked', node.dataset.conceptId === conceptId || Boolean(linkedConcepts?.has(node.dataset.conceptId))));
  }
  // The map is one Tab stop (roving tabindex): arrow keys go from step to step along the path, through the concepts
  // and controls that led there; a step reached by keyboard is panned into view.
  function focusOrder() {
    const rank = new Map([...layout.positions].sort(([, a], [, b]) => a.y - b.y || a.x - b.x).map(([id], index) => [id, index]));
    return [...viewport.querySelectorAll('[data-graph-focus]')].map((node, index) => ({ node, index, rank: rank.get(node.dataset.triggerEntryId || node.dataset.entryId) ?? 0, step: node.classList.contains('trail-graph-document') ? 1 : 0 }))
      .sort((a, b) => a.rank - b.rank || a.step - b.step || a.index - b.index).map(item => item.node);
  }
  function rove(target) {
    const nodes = [...viewport.querySelectorAll('[data-graph-focus]')];
    const current = nodes.includes(target) ? target : entryElements.get(selectedEntryId) || (layout && focusOrder().find(node => node.classList.contains('trail-graph-document'))) || nodes[0];
    for (const node of nodes) node.setAttribute('tabindex', node === current ? '0' : '-1');
  }
  function reveal(node) {
    const frameBox = canvas.getBoundingClientRect(), box = node.getBoundingClientRect(), margin = 14;
    const dx = box.left < frameBox.left + margin ? frameBox.left + margin - box.left : box.right > frameBox.right - margin ? frameBox.right - margin - box.right : 0;
    const dy = box.top < frameBox.top + margin ? frameBox.top + margin - box.top : box.bottom > frameBox.bottom - margin ? frameBox.bottom - margin - box.bottom : 0;
    if (dx || dy) { stopMotion(); fitStage = ''; translation.x += dx; translation.y += dy; transform(); }
  }
  const moves = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
  function activateNode(node, action, entryId, conceptId) {
    node.setAttribute('tabindex', '-1'); node.setAttribute('role', 'button'); node.dataset.graphFocus = '';
    node.addEventListener('click', event => { event.stopPropagation(); action(); });
    node.addEventListener('keydown', event => {
      if (event.target !== node) return;
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); action(); return; }
      if (!moves[event.key] && event.key !== 'Home' && event.key !== 'End') return;
      event.preventDefault(); event.stopPropagation();
      const order = focusOrder(), index = order.indexOf(node);
      const next = event.key === 'Home' ? order[0] : event.key === 'End' ? order.at(-1) : order[Math.max(0, Math.min(order.length - 1, index + moves[event.key]))];
      next?.focus({ preventScroll: true });
    });
    node.addEventListener('pointerenter', () => highlight(entryId, conceptId));
    node.addEventListener('pointerleave', () => highlight());
    node.addEventListener('focus', event => { if (event.target !== node) return; rove(node); if (node.matches(':focus-visible')) reveal(node); highlight(entryId, conceptId); });
    node.addEventListener('blur', () => highlight());
  }
  function toggleTransition(entryId) {
    if (splitTransitions.has(entryId)) splitTransitions.delete(entryId);
    else splitTransitions.add(entryId);
    // Presentation state only: entry data, concept IDs, and parent links stay
    // untouched. A new layout keeps both views reachable in the fixed pane.
    layout = calculateLayout(); paint(); fit();
    const action = splitTransitions.has(entryId) ? 'merge-trigger' : 'split-trigger';
    const control = [...viewport.querySelectorAll('[data-graph-action]')].find(node => node.dataset.graphAction === action && node.dataset.triggerEntryId === entryId);
    control?.focus({ preventScroll: true });
  }
  function paint() {
    viewport.replaceChildren(); entryElements = new Map(); conceptElements = new Map(); edges = [];
    root.classList.remove('is-highlighting');
    const parentEdges = element('g', { class: 'trail-graph-parent-edges' });
    const documentNodes = element('g', { class: 'trail-graph-documents' });
    const triggerNodes = element('g', { class: 'trail-graph-triggers' });
    viewport.append(parentEdges, documentNodes, triggerNodes);
    for (const entry of entries) {
      const position = layout.positions.get(entry.id), parentId = layout.effectiveParents.get(entry.id);
      if (parentId) {
        const from = layout.positions.get(parentId), trigger = { ...layout.triggers.get(entry.id), concepts: [...new Set(entry.conceptIds || [])].map(id => concepts.get(id)).filter(Boolean) };
        const context = [entry.reason && t('阅读理由：{text}', { text: entry.reason }), (entry.source?.quote || entry.quote) && t('引用原文：{text}', { text: entry.source?.quote || entry.quote }), trigger.concepts.length && t('触发概念：{text}', { text: trigger.concepts.map(concept => concept.name).join(getLanguage() === 'en' ? ', ' : '、') })].filter(Boolean).join('\n') || t('未记触发点');
        const addToggle = (container, x, y, split) => {
          const label = t(split ? '合并' : '拆开'), action = split ? 'merge-trigger' : 'split-trigger';
          const control = element('g', { class: 'trail-graph-transition-toggle', transform: `translate(${x} ${y})`, 'data-graph-action': action, 'data-trigger-entry-id': entry.id, 'aria-label': t(split ? '合并这次跳转的概念显示' : '拆开这次跳转的概念显示'), 'aria-expanded': String(split) });
          control.append(element('title', {}, t(split ? '合并概念框；不改变保存的文献或概念' : '拆开概念框；不改变保存的文献或概念')), element('rect', { width: 40, height: 17, rx: 3 }), element('text', { x: 20, y: 12.5, 'text-anchor': 'middle' }, label));
          activateNode(control, () => toggleTransition(entry.id), entry.id);
          container.append(control);
        };
        const units = trigger.split ? trigger.concepts.map((concept, index) => ({ x: trigger.x + index * 126, y: trigger.y, width: 112, height: 36, concepts: [concept] })) : [trigger];
        for (const unit of units) {
          const startX = from.x + nodeWidth / 2, startY = from.y + nodeHeight, endX = unit.x + unit.width / 2, endY = unit.y - 3, bendY = (startY + endY) / 2;
          const targetX = position.x + nodeWidth / 2, targetY = position.y - 3, returnBend = (unit.y + unit.height + targetY) / 2;
          const conceptAttributes = trigger.split ? { 'data-concept-id': unit.concepts[0].id } : {};
          const before = element('path', { class: 'trail-graph-edge trail-graph-parent-edge', d: `M${startX},${startY} C${startX},${bendY} ${endX},${bendY} ${endX},${endY}`, 'marker-end': `url(#${markerId})`, 'data-source-entry-id': parentId, 'data-target-entry-id': entry.id, 'data-edge-segment': 'to-trigger', ...conceptAttributes });
          const after = element('path', { class: 'trail-graph-edge trail-graph-parent-edge', d: `M${endX},${unit.y + unit.height} C${endX},${returnBend} ${targetX},${returnBend} ${targetX},${targetY}`, 'marker-end': `url(#${markerId})`, 'data-source-entry-id': parentId, 'data-target-entry-id': entry.id, 'data-edge-segment': 'from-trigger', ...conceptAttributes });
          // The path runs unbroken through the concepts that led on; their labels sit on the line.
          const through = element('path', { class: 'trail-graph-edge trail-graph-through-edge', d: `M${endX},${endY} V${unit.y + unit.height}`, 'data-source-entry-id': parentId, 'data-target-entry-id': entry.id, 'data-edge-segment': 'through-trigger', ...conceptAttributes });
          for (const edge of [before, through, after]) {
            edge.append(element('title', {}, context)); parentEdges.append(edge);
            edges.push({ node: edge, entryId: entry.id, parentId, conceptIds: unit.concepts.map(concept => concept.id) });
          }
          const bridge = element('g', { class: `trail-graph-trigger${unit.concepts.length ? ' has-concepts' : ''}${trigger.split ? ' is-split' : ''}`, transform: `translate(${unit.x} ${unit.y})`, 'data-trigger-entry-id': entry.id, 'data-parent-entry-id': parentId, 'aria-label': context, ...conceptAttributes });
          bridge.append(element('title', {}, context), element('rect', { class: 'trail-graph-trigger-shape', width: unit.width, height: unit.height, rx: 4 }));
          activateNode(bridge, () => { selectedEntryId = entry.id; selectedConceptId = ''; selectionClasses(); onSelectEntry(entry.id); }, entry.id);
          if (unit.concepts.length) {
            unit.concepts.slice(0, 2).forEach((concept, index) => {
              const name = compact(concept.name), chip = element('g', { class: 'trail-graph-concept', transform: `translate(7 ${5 + index * 26})`, 'data-concept-id': concept.id, 'data-entry-id': entry.id, 'aria-label': `${name}\n${context}` });
              chip.append(element('title', {}, `${name}\n${context}`), element('rect', { class: 'trail-graph-concept-hit-area', width: 98, height: 26, rx: 2 }), element('circle', { class: 'trail-graph-concept-core', cx: 3, cy: 12, r: 2.2 }));
              const label = element('text', { class: 'trail-graph-trigger-concept-label', x: unit.width / 2 - 7, 'text-anchor': 'middle' });
              const triggerLines = lines(name, 85, 10.5, 2);
              triggerLines.forEach((line, lineIndex) => label.append(element('tspan', { x: unit.width / 2 - 7, y: triggerLines.length === 1 ? 15.5 : 10 + lineIndex * 11 }, line)));
              chip.append(label);
              activateNode(chip, () => { selectedConceptId = concept.id; selectedEntryId = ''; selectionClasses(); onSelectConcept(concept.id); }, entry.id, concept.id);
              bridge.append(chip); conceptElements.set(`${entry.id}:${concept.id}`, chip);
            });
            if (!trigger.split && trigger.concepts.length > 2) bridge.append(element('text', { class: 'trail-graph-trigger-more', x: 8, y: unit.height - 7 }, t('＋{count} 个概念', { count: trigger.concepts.length - 2 })));
            if (!trigger.split && trigger.concepts.length > 1) addToggle(bridge, unit.width - 45, unit.height - 20, false);
          } else {
            const reason = compact(entry.reason) || t('未记触发点');
            const label = element('text', { class: 'trail-graph-trigger-reason', x: unit.width / 2, 'text-anchor': 'middle' });
            const snippets = lines(reason, 96, 10.5, 2);
            snippets.forEach((line, index) => label.append(element('tspan', { x: unit.width / 2, y: snippets.length === 1 ? 20 : 13 + index * 12 }, line)));
            bridge.append(label);
          }
          triggerNodes.append(bridge);
        }
        if (trigger.split) addToggle(triggerNodes, trigger.x + trigger.width - 42, trigger.y + 40, true);
      }
      const article = documents.get(entry.documentId), fullTitle = compact(article?.title) || t('未命名文献');
      const displayTitle = compact(entry.shortTitle) || shortPaperTitle(fullTitle);
      // Papers show author–year; other pages show where they live. No empty academic placeholder.
      const citation = compact(article?.citationLabel), heading = [entry.followUpState==='later'?t('留待探索'):'',citation || siteName(entry.accessUrl||article?.url)].filter(Boolean).join(' · ');
      // Screen readers hear where the step hangs on the path (Q-07).
      const parentEntry = parentId && entries.find(item => item.id === parentId), parentTitle = parentEntry && (compact(parentEntry.shortTitle) || shortPaperTitle(compact(documents.get(parentEntry.documentId)?.title)) || t('未命名文献'));
      const description = [citation, fullTitle, parentTitle && t('接在 {title} 之后', { title: parentTitle }), entry.reason && t('阅读理由：{text}', { text: entry.reason }), entry.question && t('待解问题：{text}', { text: entry.question })].filter(Boolean).join('\n');
      const node = element('g', { class: 'trail-graph-document', transform: `translate(${position.x} ${position.y})`, 'data-entry-id': entry.id, 'data-document-id': entry.documentId, 'data-short-title': displayTitle, 'aria-label': description });
      node.append(element('title', {}, description), element('rect', { class: 'trail-graph-document-shape', x: 0, y: 0, width: nodeWidth, height: nodeHeight, rx: 4 }), element('circle', { class: 'trail-graph-step-dot', cx: 0, cy: nodeHeight / 2, r: 5 }));
      const titleLabel = element('text', { class: 'trail-graph-document-label trail-graph-document-title', x: 14 });
      const titleLines = lines(displayTitle, nodeWidth - 22, 11.5, 2);
      titleLines.forEach((line, index) => titleLabel.append(element('tspan', { x: 14, y: titleLines.length === 1 ? 23 : 16 + index * 13 }, line)));
      node.append(titleLabel, element('text', { class: `trail-graph-document-citation${citation ? '' : ' is-missing'}`, x: 14, y: 45 }, citationLine(heading)));
      activateNode(node, () => { selectedEntryId = entry.id; selectedConceptId = ''; selectionClasses(); onSelectEntry(entry.id); }, entry.id);
      documentNodes.append(node); entryElements.set(entry.id, node);
    }
    selectionClasses();
  }
  function update(next = {}) {
    if (destroyed) return;
    title.textContent = t('知识图谱');
    tools.setAttribute('aria-label', t('图谱视图'));
    canvas.setAttribute('aria-label', t('阅读轨迹与概念图谱'));
    empty.textContent = t('添加一条线索后，在这里看见联系。');
    documentLegend.textContent = t('文献'); conceptLegend.textContent = t('触发点');
    hint.textContent = t('拖动平移 · 滚轮缩放'); fitButton.textContent = t('适应');
    for (const [button, label] of [[zoomOut, '缩小图谱'], [zoomIn, '放大图谱'], [fitButton, '适应：先显示当前一步附近，再按显示整个图谱']]) {
      button.title = t(label); button.setAttribute('aria-label', t(label));
    }
    entries = Array.isArray(next.entries) ? next.entries : [];
    const currentIds = new Set(entries.map(entry => entry.id));
    for (const id of splitTransitions) if (!currentIds.has(id)) splitTransitions.delete(id);
    documents = new Map((next.documents || []).map(article => [article.id, article]));
    concepts = new Map((next.concepts || []).map(concept => [concept.id, concept]));
    const used = new Set(entries.flatMap(entry => entry.conceptIds || []));
    usedConcepts = [...used].map(id => concepts.get(id)).filter(Boolean);
    conceptEntries = new Map(usedConcepts.map(concept => [concept.id, []]));
    entries.forEach(entry => new Set(entry.conceptIds || []).forEach(id => conceptEntries.get(id)?.push(entry)));
    const selectedEntryIdBefore = selectedEntryId;
    if (Object.hasOwn(next, 'selectedConceptId')) selectedConceptId = next.selectedConceptId || '';
    else if (next.selectedEntryId && next.selectedEntryId !== selectedEntryId) selectedConceptId = '';
    selectedEntryId = next.selectedEntryId || '';
    if (!used.has(selectedConceptId)) selectedConceptId = '';
    const nextMembership = JSON.stringify(entries.map(entry => [entry.id, entry.documentId, entry.parentId, [...new Set(entry.conceptIds || [])].filter(id => concepts.has(id)).sort()]).sort((a, b) => a[0].localeCompare(b[0])));
    const nextContents = JSON.stringify([getLanguage(), entries.map(entry => [entry.id, entry.shortTitle, documents.get(entry.documentId)?.title, documents.get(entry.documentId)?.citationLabel, documents.get(entry.documentId)?.url, entry.reason, entry.question, entry.quote, entry.source?.quote,entry.followUpState,entry.accessUrl]), usedConcepts.map(concept => [concept.id, concept.name])]);
    const changed = membership !== nextMembership, previousSelection = selectedEntryIdBefore;
    count.textContent = entries.length ? t('{count} 条线索', { count: entries.length }) : '';
    empty.hidden = Boolean(entries.length); canvas.hidden = !entries.length; legend.hidden = !entries.length;
    fitButton.disabled = zoomIn.disabled = zoomOut.disabled = !entries.length;
    if (!entries.length) {
      viewport.replaceChildren(); layout = null; entryElements.clear(); conceptElements.clear(); edges = [];
    } else {
      if (changed || !layout) layout = calculateLayout();
      if (changed || nextContents !== contents || !entryElements.size) paint();
      else selectionClasses();
      if (changed) {
        fitStage = '';
        const added = knownIds.size ? entries.filter(entry => !knownIds.has(entry.id)) : [];
        const view = fitView();
        if (added.length) {
          // A new step: follow it at a readable size, gliding there, rather than shrinking the whole map.
          const newest = added.reduce((latest, entry) => String(entry.createdAt || '') >= String(latest.createdAt || '') ? entry : latest, added[0]);
          markEntering(added.map(entry => entry.id));
          moveTo(view.scale >= READABLE ? view : viewOn(newest.id) || view, true);
        } else if (view.scale >= READABLE || !knownIds.size && !selectedEntryId) {
          moveTo(view.scale >= READABLE ? view : viewOn(entries.reduce((latest, entry) => String(entry.createdAt || '') >= String(latest.createdAt || '') ? entry : latest, entries[0]).id) || view, false);
        } else moveTo(viewOn(selectedEntryId) || view, Boolean(knownIds.size));
        lastSize = size();
      } else if (selectedEntryId && selectedEntryId !== previousSelection && !onScreen(selectedEntryId)) {
        // A step chosen elsewhere (the path list) comes into view at the current zoom.
        moveTo(viewOn(selectedEntryId, true), true);
      } else transform();
    }
    knownIds = new Set(entries.map(entry => entry.id));
    membership = nextMembership; contents = nextContents;
  }
  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !layout || event.target.closest('.trail-graph-document, .trail-graph-trigger, .trail-graph-concept, [data-graph-action]')) return;
    stopMotion(); fitStage = ''; event.preventDefault(); pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, translation: { ...translation } };
    canvas.setPointerCapture(event.pointerId); root.classList.add('is-panning');
  });
  canvas.addEventListener('pointermove', event => {
    if (!pointer || pointer.id !== event.pointerId) return;
    translation = { x: pointer.translation.x + event.clientX - pointer.x, y: pointer.translation.y + event.clientY - pointer.y }; transform();
  });
  const stopPan = () => { pointer = null; root.classList.remove('is-panning'); };
  canvas.addEventListener('pointerup', stopPan); canvas.addEventListener('pointercancel', stopPan); canvas.addEventListener('lostpointercapture', stopPan);
  canvas.addEventListener('wheel', event => {
    if (!layout) return; event.preventDefault(); stopMotion(); fitStage = '';
    const bounds = canvas.getBoundingClientRect();
    zoom(Math.exp(-Math.max(-120, Math.min(120, event.deltaY)) * .006), { x: event.clientX - bounds.left, y: event.clientY - bounds.top });
  }, { passive: false });
  canvas.addEventListener('keydown', event => {
    if (event.target !== canvas || !layout) return;
    const shifts = { ArrowLeft: [35, 0], ArrowRight: [-35, 0], ArrowUp: [0, 35], ArrowDown: [0, -35] };
    if (shifts[event.key]) {
      event.preventDefault(); translation.x += shifts[event.key][0]; translation.y += shifts[event.key][1]; transform();
    } else if (event.key === '+' || event.key === '=') { event.preventDefault(); zoom(1.3); }
    else if (event.key === '-') { event.preventDefault(); zoom(1 / 1.3); }
    else if (event.key === '0' || event.key === 'Home') { event.preventDefault(); fit(true); }
  });
  const observer = new ResizeObserver(() => {
    if (destroyed || !layout) return;
    const nextSize = size();
    if (lastSize.width && lastSize.height) {
      // Preserve the world point at the pane center when the panel is resized.
      const dx = (nextSize.width - lastSize.width) / 2, dy = (nextSize.height - lastSize.height) / 2;
      translation.x += dx; translation.y += dy;
      if (motion && motionEnds) { motionEnds.from.x += dx; motionEnds.from.y += dy; motionEnds.to.translation.x += dx; motionEnds.to.translation.y += dy; }
      transform();
    }
    lastSize = nextSize;
  });
  observer.observe(frame);
  update();
  return {
    update, fit,
    destroy() { if (destroyed) return; destroyed = true; stopMotion(); observer.disconnect(); root.remove(); entries = []; entryElements.clear(); conceptElements.clear(); conceptEntries.clear(); lineCache.clear(); splitTransitions.clear(); edges = []; }
  };
}
