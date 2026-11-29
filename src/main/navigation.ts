export function isAllowedRendererNavigation(
  url: string,
  devUrl: string,
  rendererFileUrl: string
): boolean {
  if (devUrl) {
    try {
      return new URL(url).origin === new URL(devUrl).origin
    } catch {
      return false
    }
  }
  return url === rendererFileUrl || url.startsWith(`${rendererFileUrl}#`)
}

export function isCaptureSender(
  event: { sender: { id: number }; senderFrame: unknown },
  win: { webContents: { id: number; mainFrame: unknown } } | null
): boolean {
  return Boolean(
    win && event.sender.id === win.webContents.id && event.senderFrame === win.webContents.mainFrame
  )
}
