// 冒烟后置独立注入片段：由 smoke.cjs 在主模板之后单独 executeJavaScript 执行，勿并入 01–17 主模板。
module.exports = `(async () => {
      const session = await window.ws.agent.createSession({
        id: 's-smoke-long',
        agent: 'claude',
        title: '长会话验证'
      })
      const now = Date.now()
      for (let index = 0; index < 80; index += 1) {
        await window.ws.agent.saveMessage({
          id: 'smoke-long-' + index,
          sessionId: session.id,
          role: index % 2 === 0 ? 'user' : 'assistant',
          text: '长会话消息 ' + index,
          timeLabel: '刚刚',
          createdAt: now + index
        })
      }
      return true
    })()`
