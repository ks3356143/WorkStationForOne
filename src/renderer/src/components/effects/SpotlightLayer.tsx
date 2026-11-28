/** 聚光层：绝对定位、跟随指针的半透明光斑 + 1px 描边光环；不参与布局。 */
export function SpotlightLayer({ shift = false }: { shift?: boolean }) {
  return (
    <>
      <span className="w1-spot" aria-hidden="true" />
      <span className="w1-spotborder" aria-hidden="true" />
      {shift ? (
        <span className="w1-shiftlayer" aria-hidden="true">
          <i />
        </span>
      ) : null}
    </>
  )
}
