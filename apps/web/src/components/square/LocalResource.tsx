import { createSignal, onCleanup, onMount, Show } from 'solid-js'
import { client } from '../../lib/store/client.ts'

export const labels = {
  template: 'PPT 模板',
  example: '优秀案例',
  skill: 'PPT 技能',
  prompt: '提示词库',
}
export type Kind = keyof typeof labels
export interface Card {
  id: string
  kind: Kind
  title: string
  category: string
  summary: string
  pages: number
  installed: boolean
}
export interface Entry extends Card {
  prompt: string
  size: number
  skill: string
  ext: string
}
export const endpoint = '/api/square/library'
export const path = (item: Card) => `${endpoint}/${item.id}`
export const deck = (kind: Kind) => kind === 'template' || kind === 'example'

/** 预览使用请求头鉴权，避免把令牌带入代理的访问日志。 */
export function Page(props: { item: Card; n: number }) {
  const [src, setSrc] = createSignal('')
  const [failed, setFailed] = createSignal(false)
  const controller = new AbortController()
  onCleanup(() => {
    controller.abort()
    if (src()) URL.revokeObjectURL(src())
  })
  let el!: HTMLDivElement
  onMount(() => {
    const load = async () => {
      try {
        const res = await client.raw(`${path(props.item)}/page?n=${props.n}`, {
          signal: controller.signal,
        })
        if (!res.ok) throw new Error()
        const blob = await res.blob()
        if (!controller.signal.aborted) setSrc(URL.createObjectURL(blob))
      } catch {
        setFailed(true)
      }
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect()
          void load()
        }
      },
      { rootMargin: '280px' },
    )
    observer.observe(el)
    onCleanup(() => observer.disconnect())
  })
  return (
    <div class="ds-page" ref={el}>
      <Show when={src()} fallback={failed() ? '预览加载失败' : '正在加载预览…'}>
        <img src={src()} alt={`${props.item.title} 第 ${props.n} 页`} />
      </Show>
    </div>
  )
}
