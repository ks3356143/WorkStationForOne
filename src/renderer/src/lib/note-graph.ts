import type { NoteGraph, NoteGraphEdge, NoteGraphNode } from '../../../shared/ipc'

export const NOTE_GRAPH_WIDTH = 1000
export const NOTE_GRAPH_HEIGHT = 620
export const NOTE_GRAPH_MIN_ZOOM = 0.45
export const NOTE_GRAPH_MAX_ZOOM = 2.4
export const NOTE_GRAPH_ZOOM_STEP = 1.2
export const NOTE_GRAPH_PAN_STEP = 40
export const NOTE_GRAPH_PAN_MARGIN = 120

export interface NoteGraphViewport {
  zoom: number
  panX: number
  panY: number
}

export const NOTE_GRAPH_DEFAULT_VIEW: NoteGraphViewport = Object.freeze({
  zoom: 1,
  panX: 0,
  panY: 0
})

export interface ScreenRect {
  left: number
  top: number
  width: number
  height: number
}

export interface GraphNodeLayout {
  node: NoteGraphNode
  x: number
  y: number
  radius: number
}

export interface GraphEdgeLayout {
  edge: NoteGraphEdge
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface NoteGraphLayout {
  nodes: GraphNodeLayout[]
  edges: GraphEdgeLayout[]
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

export function clampGraphZoom(value: number): number {
  return clamp(Number.isFinite(value) ? value : 1, NOTE_GRAPH_MIN_ZOOM, NOTE_GRAPH_MAX_ZOOM)
}

function clampPan(view: NoteGraphViewport): NoteGraphViewport {
  return {
    zoom: view.zoom,
    panX: clamp(
      view.panX,
      NOTE_GRAPH_PAN_MARGIN - NOTE_GRAPH_WIDTH * view.zoom,
      NOTE_GRAPH_WIDTH - NOTE_GRAPH_PAN_MARGIN
    ),
    panY: clamp(
      view.panY,
      NOTE_GRAPH_PAN_MARGIN - NOTE_GRAPH_HEIGHT * view.zoom,
      NOTE_GRAPH_HEIGHT - NOTE_GRAPH_PAN_MARGIN
    )
  }
}

/** 屏幕坐标 → 未变换的 viewBox 坐标，兼容 preserveAspectRatio 留下的留白。 */
export function screenToGraphPoint(
  clientX: number,
  clientY: number,
  rect: ScreenRect
): { x: number; y: number } {
  const scale = Math.min(rect.width / NOTE_GRAPH_WIDTH, rect.height / NOTE_GRAPH_HEIGHT) || 1
  const offsetX = (rect.width - NOTE_GRAPH_WIDTH * scale) / 2
  const offsetY = (rect.height - NOTE_GRAPH_HEIGHT * scale) / 2
  return {
    x: (clientX - rect.left - offsetX) / scale,
    y: (clientY - rect.top - offsetY) / scale
  }
}

/** 保持指针下的图坐标不动，缩放后反推新的平移量。 */
export function zoomGraphView(
  view: NoteGraphViewport,
  pointer: { x: number; y: number },
  zoom: number
): NoteGraphViewport {
  const next = clampGraphZoom(zoom)
  const graphX = (pointer.x - view.panX) / view.zoom
  const graphY = (pointer.y - view.panY) / view.zoom
  return clampPan({
    zoom: next,
    panX: pointer.x - graphX * next,
    panY: pointer.y - graphY * next
  })
}

export function panGraphView(view: NoteGraphViewport, dx: number, dy: number): NoteGraphViewport {
  return clampPan({ zoom: view.zoom, panX: view.panX + dx, panY: view.panY + dy })
}

export function sameGraphViewport(a: NoteGraphViewport, b: NoteGraphViewport): boolean {
  return a.zoom === b.zoom && a.panX === b.panX && a.panY === b.panY
}

/** 滚轮按 deltaY 指数缩放：鼠标一档与触控板连续小步都得到相近的手感。 */
export function wheelZoomFactor(deltaY: number): number {
  if (!Number.isFinite(deltaY) || deltaY === 0) return 1
  return Math.exp(-clamp(deltaY, -120, 120) * 0.0015)
}

export type GraphKeyAction =
  | { kind: 'zoom'; factor: number }
  | { kind: 'reset' }
  | { kind: 'pan'; dx: number; dy: number }

export function graphKeyAction(key: string): GraphKeyAction | null {
  if (key === '+' || key === '=') return { kind: 'zoom', factor: NOTE_GRAPH_ZOOM_STEP }
  if (key === '-') return { kind: 'zoom', factor: 1 / NOTE_GRAPH_ZOOM_STEP }
  if (key === '0') return { kind: 'reset' }
  if (key === 'ArrowLeft') return { kind: 'pan', dx: -NOTE_GRAPH_PAN_STEP, dy: 0 }
  if (key === 'ArrowRight') return { kind: 'pan', dx: NOTE_GRAPH_PAN_STEP, dy: 0 }
  if (key === 'ArrowUp') return { kind: 'pan', dx: 0, dy: -NOTE_GRAPH_PAN_STEP }
  if (key === 'ArrowDown') return { kind: 'pan', dx: 0, dy: NOTE_GRAPH_PAN_STEP }
  return null
}

export function neighborIds(edges: readonly NoteGraphEdge[]): Map<string, Set<string>> {
  const neighbors = new Map<string, Set<string>>()
  const add = (from: string, to: string) => {
    const existing = neighbors.get(from)
    if (existing) existing.add(to)
    else neighbors.set(from, new Set([to]))
  }
  for (const edge of edges) {
    if (edge.sourceId === edge.targetId) continue
    add(edge.sourceId, edge.targetId)
    add(edge.targetId, edge.sourceId)
  }
  return neighbors
}

export function withoutIsolatedNodes(graph: NoteGraph): NoteGraph {
  const neighbors = neighborIds(graph.edges)
  return {
    nodes: graph.nodes.filter((node) => neighbors.has(node.id)),
    edges: graph.edges.filter(
      (edge) => neighbors.has(edge.sourceId) && neighbors.has(edge.targetId)
    )
  }
}

export function isolatedNodeCount(graph: NoteGraph): number {
  return graph.nodes.length - withoutIsolatedNodes(graph).nodes.length
}

export interface GraphTagStat {
  tag: string
  tone: number
  count: number
}

export function tagTone(tag?: string): number {
  const value = tag?.trim()
  if (!value) return 0
  let hash = 0
  for (const char of value) {
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) | 0
  }
  return (((hash % 6) + 6) % 6) + 1
}

export function tagStats(nodes: readonly NoteGraphNode[], limit = 50): GraphTagStat[] {
  const counts = new Map<string, number>()
  for (const node of nodes) {
    const tag = node.tag?.trim()
    if (!tag) continue
    counts.set(tag, (counts.get(tag) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, tone: tagTone(tag), count }))
    .sort((a, b) => b.count - a.count || (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0))
    .slice(0, Math.max(0, limit))
}

export const GRAPH_CELL_SIZE = 160
export const GRAPH_REPULSION_RADIUS = 160

/** 大图减少迭代轮次，小图保留原有收敛精度。 */
export function graphIterationBudget(count: number): number {
  if (!Number.isFinite(count) || count <= 3) return 150
  if (count <= 120) return 110
  return Math.max(24, Math.round(110 - (count - 120) * 0.3071429))
}

interface SpatialHash {
  cells: number[][]
  counts: Uint16Array
  cellXs: Uint16Array
  cellYs: Uint16Array
  columns: number
  rows: number
}

function createSpatialHash(width: number, height: number, count: number): SpatialHash {
  const columns = Math.ceil(width / GRAPH_CELL_SIZE)
  const rows = Math.ceil(height / GRAPH_CELL_SIZE)
  return {
    cells: new Array(columns * rows),
    counts: new Uint16Array(columns * rows),
    cellXs: new Uint16Array(count),
    cellYs: new Uint16Array(count),
    columns,
    rows
  }
}

/** 每轮复用 cell 数组；cell 内索引按节点顺序排列，遍历结果确定。 */
function buildSpatialHash(xs: Float64Array, ys: Float64Array, hash: SpatialHash): void {
  const { cells, counts, cellXs, cellYs, columns } = hash
  counts.fill(0)
  for (let index = 0; index < xs.length; index += 1) {
    const cellX = Math.floor(xs[index] / GRAPH_CELL_SIZE)
    const cellY = Math.floor(ys[index] / GRAPH_CELL_SIZE)
    cellXs[index] = cellX
    cellYs[index] = cellY
    const key = cellY * columns + cellX
    let cell = cells[key]
    if (!cell) {
      cell = []
      cells[key] = cell
    }
    cell[counts[key]] = index
    counts[key] += 1
  }
}

/**
 * 轻量确定性力导向布局：圆环初始化 + 空间哈希斥力 / 边弹簧 / 向心。
 * 不引入随机数，同一份笔记每次打开位置一致，也方便测试。
 */
export function layoutNoteGraph(
  graph: NoteGraph,
  width = NOTE_GRAPH_WIDTH,
  height = NOTE_GRAPH_HEIGHT
): NoteGraphLayout {
  const count = graph.nodes.length
  if (count === 0) return { nodes: [], edges: [] }

  const degree = new Map<string, number>()
  for (const edge of graph.edges) {
    degree.set(edge.sourceId, (degree.get(edge.sourceId) ?? 0) + 1)
    degree.set(edge.targetId, (degree.get(edge.targetId) ?? 0) + 1)
  }
  const radii = graph.nodes.map((node) => 14 + Math.min(8, (degree.get(node.id) ?? 0) * 1.8))
  const padding = 42
  const cx = width / 2
  const cy = height / 2
  const spread = Math.min(width, height) * 0.3

  const xs = new Float64Array(count)
  const ys = new Float64Array(count)
  for (let index = 0; index < count; index += 1) {
    if (count === 1) {
      xs[index] = cx
      ys[index] = cy
    } else {
      const angle = (index / count) * Math.PI * 2 - Math.PI / 2
      const ring = spread * (0.66 + (index % 3) * 0.17)
      xs[index] = cx + Math.cos(angle) * ring
      ys[index] = cy + Math.sin(angle) * ring
    }
  }
  const vx = new Float64Array(count)
  const vy = new Float64Array(count)
  const indexOf = new Map(graph.nodes.map((node, index) => [node.id, index]))
  const linkSources = new Int32Array(graph.edges.length)
  const linkTargets = new Int32Array(graph.edges.length)
  let linkCount = 0
  for (const edge of graph.edges) {
    const source = indexOf.get(edge.sourceId)
    const target = indexOf.get(edge.targetId)
    if (source === undefined || target === undefined || source === target) continue
    linkSources[linkCount] = source
    linkTargets[linkCount] = target
    linkCount += 1
  }

  const iterations = graphIterationBudget(count)
  const fx = new Float64Array(count)
  const fy = new Float64Array(count)
  const spatialHash = createSpatialHash(width, height, count)
  const radiusSquared = GRAPH_REPULSION_RADIUS * GRAPH_REPULSION_RADIUS
  let stableIterations = 0
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    fx.fill(0)
    fy.fill(0)
    buildSpatialHash(xs, ys, spatialHash)
    const { cells, counts, cellXs, cellYs, columns, rows } = spatialHash

    for (let i = 0; i < count; i += 1) {
      const xi = xs[i]
      const yi = ys[i]
      const cellX = cellXs[i]
      const cellY = cellYs[i]
      for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
        const neighborY = cellY + offsetY
        if (neighborY < 0 || neighborY >= rows) continue
        for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
          const neighborX = cellX + offsetX
          if (neighborX < 0 || neighborX >= columns) continue
          const key = neighborY * columns + neighborX
          const cellLeft = neighborX * GRAPH_CELL_SIZE
          const cellTop = neighborY * GRAPH_CELL_SIZE
          const cellDx =
            xi < cellLeft
              ? cellLeft - xi
              : xi > cellLeft + GRAPH_CELL_SIZE
                ? xi - cellLeft - GRAPH_CELL_SIZE
                : 0
          const cellDy =
            yi < cellTop
              ? cellTop - yi
              : yi > cellTop + GRAPH_CELL_SIZE
                ? yi - cellTop - GRAPH_CELL_SIZE
                : 0
          if (cellDx * cellDx + cellDy * cellDy > radiusSquared) continue
          const candidates = cells[key]
          const candidateCount = counts[key]
          if (!candidates || candidateCount === 0) continue
          for (let cursor = 0; cursor < candidateCount; cursor += 1) {
            const j = candidates[cursor]
            if (j <= i) continue
            const dx = xi - xs[j]
            const dy = yi - ys[j]
            const distanceSquared = dx * dx + dy * dy
            if (distanceSquared > radiusSquared) continue
            if (distanceSquared < 1) {
              fx[i] += 5.125
              fx[j] -= 5.125
              continue
            }
            const distance = Math.sqrt(distanceSquared)
            const repel = 820 / Math.max(160, distanceSquared)
            const scale = repel / distance
            const forceX = dx * scale
            const forceY = dy * scale
            fx[i] += forceX
            fy[i] += forceY
            fx[j] -= forceX
            fy[j] -= forceY
          }
        }
      }
    }

    for (let linkIndex = 0; linkIndex < linkCount; linkIndex += 1) {
      const source = linkSources[linkIndex]
      const target = linkTargets[linkIndex]
      const dx = xs[target] - xs[source]
      const dy = ys[target] - ys[source]
      const distance = Math.max(1, Math.sqrt(dx * dx + dy * dy))
      const spring = ((distance - 118) * 0.006) / distance
      const forceX = dx * spring
      const forceY = dy * spring
      fx[source] += forceX
      fy[source] += forceY
      fx[target] -= forceX
      fy[target] -= forceY
    }

    let maxDisplacement = 0
    for (let i = 0; i < count; i += 1) {
      fx[i] += (cx - xs[i]) * 0.0018
      fy[i] += (cy - ys[i]) * 0.0018
      vx[i] = (vx[i] + fx[i]) * 0.82
      vy[i] = (vy[i] + fy[i]) * 0.82
      let nextX = xs[i] + vx[i]
      let nextY = ys[i] + vy[i]
      if (nextX < padding) nextX = padding
      else if (nextX > width - padding) nextX = width - padding
      if (nextY < padding) nextY = padding
      else if (nextY > height - padding) nextY = height - padding
      const displacementX = Math.abs(nextX - xs[i])
      const displacementY = Math.abs(nextY - ys[i])
      if (displacementX > maxDisplacement) maxDisplacement = displacementX
      if (displacementY > maxDisplacement) maxDisplacement = displacementY
      xs[i] = nextX
      ys[i] = nextY
    }
    stableIterations = maxDisplacement < 0.035 ? stableIterations + 1 : 0
    if (iteration >= 23 && stableIterations >= 8) break
  }

  const nodes = graph.nodes.map((node, index) => ({
    node,
    x: xs[index],
    y: ys[index],
    radius: radii[index]
  }))
  const nodeById = new Map(nodes.map((item) => [item.node.id, item]))
  const edges = graph.edges
    .map((edge) => {
      const source = nodeById.get(edge.sourceId)
      const target = nodeById.get(edge.targetId)
      if (!source || !target) return null
      return {
        edge,
        x1: source.x,
        y1: source.y,
        x2: target.x,
        y2: target.y
      }
    })
    .filter((edge): edge is GraphEdgeLayout => Boolean(edge))

  return { nodes, edges }
}
