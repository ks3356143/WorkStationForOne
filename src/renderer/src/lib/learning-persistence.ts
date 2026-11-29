import {
  bindLearningPersistence,
  replaceLearningItems,
  useWorkstation
} from '../store/useWorkstation'
import type {
  LearningDraft,
  LearningItemRecord,
  LearningPatch,
  LearningRating
} from '../../../shared/ipc'
import { registerDomainRefresher } from '../store/domain-refresh'

export interface HydrateLearningDeps {
  list: () => Promise<LearningItemRecord[]>
  bootstrap: (items: LearningItemRecord[]) => Promise<void>
  create: (draft: LearningDraft) => Promise<LearningItemRecord>
  update: (id: string, patch: LearningPatch) => Promise<void>
  remove?: (id: string) => Promise<boolean>
  review: (id: string, rating: LearningRating) => Promise<LearningItemRecord>
}

export async function hydrateLearning(
  deps: HydrateLearningDeps | undefined = bridgeLearning()
): Promise<void> {
  if (!deps) {
    useWorkstation.setState({ learningReady: true })
    return
  }

  const remove = deps.remove
  bindLearningPersistence({
    create: deps.create,
    update: deps.update,
    ...(remove ? { remove: (id: string) => remove(id) } : {}),
    review: deps.review
  })
  useWorkstation.getState().refreshLearningNewIntroduced()

  try {
    const stored = await deps.list()
    if (stored.length === 0) {
      await deps.bootstrap(useWorkstation.getState().learningItems)
      // 空库也可能读到空：停用卡全部被清掉时不能让种子借机复活。
      replaceLearning(await deps.list())
      return
    }
    replaceLearning(stored)
  } catch (error) {
    console.error('[persistence] 学习卡片读取失败，使用内存种子数据', error)
    // 失败也标记就绪，否则视图会一直停在占位态
    useWorkstation.setState({ learningReady: true })
  }
}

export function replaceLearning(items: LearningItemRecord[]): void {
  replaceLearningItems(items)
}

export async function refreshLearningFromDatabase(
  deps: HydrateLearningDeps | undefined = bridgeLearning(),
  isCurrent?: () => boolean
): Promise<void> {
  if (!deps) return
  const items = await deps.list()
  if (isCurrent && !isCurrent()) return
  replaceLearning(items)
}

registerDomainRefresher('learning', (isCurrent) =>
  refreshLearningFromDatabase(undefined, isCurrent)
)

function bridgeLearning(): HydrateLearningDeps | undefined {
  return typeof window === 'undefined' ? undefined : window.ws?.learning
}
