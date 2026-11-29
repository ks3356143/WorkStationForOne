import { memo } from 'react'
import type { NoteGraphLayout } from '../../lib/note-graph'
import { tagTone } from '../../lib/note-graph'

interface GraphSceneProps {
  layout: NoteGraphLayout
  activeId: string | null
  neighbors: ReadonlyMap<string, ReadonlySet<string>>
  activeNeighbors?: ReadonlySet<string>
  onOpen: (id: string) => void
  onActivate: (id: string) => void
  onDeactivate: () => void
}

function nodeIdFromTarget(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null
  return target.closest<SVGGElement>('.w1-gnode')?.dataset.nodeId ?? null
}

function GraphSceneView({
  layout,
  activeId,
  neighbors,
  activeNeighbors,
  onOpen,
  onActivate,
  onDeactivate
}: GraphSceneProps) {
  const showLabels = layout.nodes.length <= 180
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: 根层事件委托，节点保留独立 button 语义
    <g
      className="w1-gscene"
      onMouseOver={(event) => {
        const id = nodeIdFromTarget(event.target)
        if (id) onActivate(id)
      }}
      onMouseOut={(event) => {
        const id = nodeIdFromTarget(event.target)
        if (id && id !== nodeIdFromTarget(event.relatedTarget)) onDeactivate()
      }}
      onFocus={(event) => {
        const id = nodeIdFromTarget(event.target)
        if (id) onActivate(id)
      }}
      onBlur={(event) => {
        const id = nodeIdFromTarget(event.target)
        if (id && id !== nodeIdFromTarget(event.relatedTarget)) onDeactivate()
      }}
      onClick={(event) => {
        const id = nodeIdFromTarget(event.target)
        if (id) onOpen(id)
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        const id = nodeIdFromTarget(event.target)
        if (!id) return
        event.preventDefault()
        onOpen(id)
      }}
    >
      <g className="w1-gedges">
        {layout.edges.map((item) => {
          const active = activeId === item.edge.sourceId || activeId === item.edge.targetId
          return (
            <line
              key={`${item.edge.sourceId}-${item.edge.targetId}-${item.edge.title}`}
              className={`w1-gedge${active ? ' active' : ''}`}
              x1={item.x1}
              y1={item.y1}
              x2={item.x2}
              y2={item.y2}
            />
          )
        })}
      </g>
      <g className="w1-gnodes">
        {layout.nodes.map((item, index) => {
          const tone = tagTone(item.node.tag)
          return (
            <g
              key={item.node.id}
              data-node-id={item.node.id}
              className={[
                'w1-gnode',
                tone > 0 ? `w1-gtone-${tone}` : '',
                activeId === item.node.id ? 'active' : '',
                activeNeighbors?.has(item.node.id) ? 'connected' : '',
                item.node.pinned ? 'pinned' : '',
                neighbors.has(item.node.id) ? '' : 'isolated'
              ]
                .filter(Boolean)
                .join(' ')}
              transform={`translate(${item.x} ${item.y})`}
              style={showLabels ? { animationDelay: `${Math.min(index * 22, 400)}ms` } : undefined}
              role="button"
              tabIndex={0}
              aria-label={`打开笔记：${item.node.title}${
                item.node.tag ? `（${item.node.tag}）` : ''
              }`}
            >
              <circle r={item.radius} />
              {showLabels ? (
                <text y={item.radius + 16}>
                  {item.node.title.length > 14
                    ? `${item.node.title.slice(0, 14)}…`
                    : item.node.title}
                </text>
              ) : null}
            </g>
          )
        })}
      </g>
    </g>
  )
}

export const GraphScene = memo(GraphSceneView)
