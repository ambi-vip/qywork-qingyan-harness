import { createMemo, createResource, createSignal, For, onCleanup, Show } from 'solid-js'
import { client } from '../../lib/store/client.ts'
import {
  IconChat,
  IconCheck,
  IconChevron,
  IconGrid,
  IconImage,
  IconLayers,
  IconPlus,
  IconRows,
  IconSearch,
  IconSkillSolid,
  IconX,
} from '../Icons.tsx'
import { type Card, endpoint, type Kind, labels, Page } from './LocalResource.tsx'

const types = { all: '全部资源', ...labels }
const icons = {
  all: IconGrid,
  template: IconLayers,
  example: IconImage,
  skill: IconSkillSolid,
  prompt: IconChat,
}
type Filter = keyof typeof types
interface Result {
  page: number
  pageSize: number
  total: number
  items: Card[]
}
interface Facets {
  counts: Partial<Record<Kind, number>>
  categories: { category: string; n: number }[]
  more: boolean
}

/** 同一时间只保留当前搜索的请求。筛选改变时由资源源键决定展示哪一页。 */
function catalogRequest<T>(params: () => URLSearchParams, revision: () => number) {
  let controller: AbortController | undefined
  onCleanup(() => controller?.abort())
  return createResource(
    () => ({ params: params(), revision: revision() }),
    async ({ params }) => {
      controller?.abort()
      controller = new AbortController()
      return client.api<T>(`${endpoint}?${params}`, { signal: controller.signal })
    },
  )
}

function Search(props: { label: string; value: string; onSearch: (q: string) => void }) {
  let timer: ReturnType<typeof setTimeout>
  onCleanup(() => clearTimeout(timer))
  return (
    <label class="ds-search">
      <IconSearch size={16} />
      <input
        type="search"
        aria-label={props.label}
        maxlength={200}
        placeholder={props.label}
        value={props.value}
        onInput={(e) => {
          clearTimeout(timer)
          const value = e.currentTarget.value
          timer = setTimeout(() => props.onSearch(value), value ? 240 : 0)
        }}
      />
    </label>
  )
}

function Pager(props: { result: Result; go: (page: number) => void }) {
  const count = () => Math.ceil(props.result.total / props.result.pageSize)
  const page = () => props.result.page
  return (
    <footer class="ds-pages">
      <span aria-live="polite">共 {props.result.total.toLocaleString()} 项</span>
      <Show when={count() > 1}>
        <button
          type="button"
          aria-label="上一页"
          disabled={page() === 1}
          onClick={() => props.go(page() - 1)}
        >
          <IconChevron dir="left" size={16} />
        </button>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const n = Number(new FormData(e.currentTarget).get('page'))
            if (Number.isInteger(n) && n >= 1 && n <= count()) props.go(n)
          }}
        >
          <input
            name="page"
            aria-label="跳转页码"
            inputmode="numeric"
            pattern="[0-9]+"
            value={page()}
            onBlur={(e) => {
              e.currentTarget.value = String(page())
            }}
          />{' '}
          / {count()}
        </form>
        <button
          type="button"
          aria-label="下一页"
          disabled={page() === count()}
          onClick={() => props.go(page() + 1)}
        >
          <IconChevron dir="right" size={16} />
        </button>
      </Show>
    </footer>
  )
}

export function LocalCatalog(props: {
  revision: number
  busy: boolean
  open: (x: Card) => void
  use: (x: Card) => void
  publish: (k: Kind | '') => void
  close: () => void
}) {
  let scroll!: HTMLDivElement
  const [filter, setFilter] = createSignal({
    kind: 'all' as Filter,
    category: '',
    q: '',
    sort: 'newest',
    page: 1,
  })
  const [covers, setCovers] = createSignal(false)
  const [term, setTerm] = createSignal('')
  const [expanded, setExpanded] = createSignal(false)
  const kind = createMemo(() => filter().kind)
  const selectedKind = () => {
    const k = kind()
    return k === 'all' ? '' : k
  }
  const change = (patch: Partial<ReturnType<typeof filter>>) => {
    setFilter((f) => ({ ...f, page: 1, ...patch }))
    scroll.scrollTop = 0
    setExpanded(false)
  }
  const [facets, stats] = catalogRequest<Facets>(
    () => new URLSearchParams({ facets: '1', kind: selectedKind(), q: term() }),
    () => props.revision,
  )
  const [result, list] = catalogRequest<Result>(
    () => new URLSearchParams({ ...filter(), kind: selectedKind(), page: String(filter().page) }),
    () => props.revision,
  )
  const count = (k: Filter) => {
    const counts = facets.error ? undefined : facets()?.counts
    if (!counts) return '…'
    return (
      k === 'all' ? Object.values(counts).reduce((n, m) => n + m, 0) : (counts[k] ?? 0)
    ).toLocaleString()
  }
  const category = (value: string) => change({ category: value })
  return (
    <>
      <aside class="ds-rail">
        <h2>
          <span>
            <IconLayers size={18} />
          </span>
          创作广场
        </h2>
        <nav aria-label="资源类型">
          <For each={Object.keys(types) as Filter[]}>
            {(k) => {
              const Icon = icons[k]
              return (
                <button
                  type="button"
                  aria-pressed={k === kind()}
                  aria-label={types[k]}
                  onClick={() => {
                    setTerm('')
                    change({ kind: k, category: '' })
                  }}
                >
                  <Icon size={17} />
                  {types[k]}
                  <small>{count(k)}</small>
                </button>
              )
            }}
          </For>
        </nav>
        <div class="ds-categories" classList={{ 'ds-expanded': expanded() }}>
          <h3>分类</h3>
          <Show
            when={!facets.error}
            fallback={
              <button type="button" onClick={() => stats.refetch()}>
                重新加载分类
              </button>
            }
          >
            <Show when={term() || (facets()?.categories.length ?? 0) > 8}>
              <Search label="搜索分类" value={term()} onSearch={setTerm} />
            </Show>
            <nav aria-label="资源分类">
              <button type="button" aria-pressed={!filter().category} onClick={() => category('')}>
                全部分类
              </button>
              <For each={facets()?.categories}>
                {(c) => (
                  <button
                    type="button"
                    aria-pressed={filter().category === c.category}
                    onClick={() => category(c.category)}
                  >
                    <span data-tip={c.category}>{c.category}</span>
                    <small>{c.n.toLocaleString()}</small>
                  </button>
                )}
              </For>
              <Show when={facets()?.more}>
                <p>搜索分类查看更多</p>
              </Show>
              <Show when={term() && !facets.loading && !facets()?.categories.length}>
                <p>没有匹配的分类</p>
              </Show>
            </nav>
          </Show>
        </div>
      </aside>
      <section class="ds-main">
        <header>
          <h2>{types[kind()]}</h2>
          <button
            type="button"
            class="btn-primary"
            disabled={props.busy}
            onClick={() => props.publish(selectedKind())}
          >
            <IconPlus size={16} />
            发布资源
          </button>
          <button
            type="button"
            class="ds-close"
            disabled={props.busy}
            aria-label="关闭"
            onClick={props.close}
          >
            <IconX size={18} />
          </button>
        </header>
        <div class="ds-bar">
          <Search label="搜索名称、分类或内容" value={filter().q} onSearch={(q) => change({ q })} />
          <button
            type="button"
            class="ds-filter"
            aria-expanded={expanded()}
            onClick={() => setExpanded((v) => !v)}
          >
            分类
            <IconChevron size={14} />
          </button>
          <label class="ds-sort">
            <select
              aria-label="排序"
              value={filter().sort}
              onChange={(e) => change({ sort: e.currentTarget.value })}
            >
              <option value="newest">最新发布</option>
              <option value="oldest">最早发布</option>
              <option value="title">按名称</option>
            </select>
            <IconChevron size={14} />
          </label>
          <div class="ds-switch">
            <button
              type="button"
              aria-label="紧凑视图"
              data-tip="紧凑视图"
              aria-pressed={!covers()}
              onClick={() => {
                setCovers(false)
                scroll.scrollTop = 0
              }}
            >
              <IconRows size={17} />
            </button>
            <button
              type="button"
              aria-label="封面视图"
              data-tip="封面视图"
              aria-pressed={covers()}
              onClick={() => {
                setCovers(true)
                scroll.scrollTop = 0
              }}
            >
              <IconGrid size={16} />
            </button>
          </div>
        </div>
        <Show when={filter().category}>
          <button type="button" class="ds-chip" onClick={() => category('')}>
            {filter().category}
            <IconX size={13} />
          </button>
        </Show>
        <div class="ds-scroll" ref={scroll} aria-busy={result.loading}>
          <Show
            when={!result.error}
            fallback={
              <button class="btn-ghost" type="button" onClick={() => list.refetch()}>
                资源加载失败，点击重试
              </button>
            }
          >
            <Show when={result()} fallback={<p>正在读取资源…</p>}>
              {(data) => (
                <div class="ds-grid" classList={{ 'ds-covers': covers() }}>
                  <For
                    each={data().items}
                    fallback={
                      <div class="ds-empty">
                        {filter().q || filter().category
                          ? '没有匹配的资源'
                          : '还没有资源，点击发布即可添加。'}
                        <Show when={filter().q || filter().category}>
                          <button
                            type="button"
                            class="btn-ghost"
                            onClick={() => change({ q: '', category: '' })}
                          >
                            清除筛选
                          </button>
                        </Show>
                      </div>
                    }
                  >
                    {(entry) => {
                      const Icon = icons[entry.kind]
                      const skill = entry.kind === 'skill'
                      const action = skill ? (entry.installed ? '已安装' : '查看技能') : '使用'
                      return (
                        <div class="ds-card" data-kind={entry.kind}>
                          <button
                            type="button"
                            class="ds-open"
                            disabled={props.busy}
                            onClick={() => props.open(entry)}
                          >
                            <Show
                              when={covers() && entry.pages}
                              fallback={
                                <span class="ds-glyph">
                                  <Icon size={22} />
                                </span>
                              }
                            >
                              <Page item={entry} n={1} />
                            </Show>
                            <div class="ds-copy">
                              <strong data-tip={entry.title}>{entry.title}</strong>
                              <p>{entry.summary || labels[entry.kind]}</p>
                              <small>
                                {[
                                  labels[entry.kind],
                                  entry.category,
                                  entry.pages ? `${entry.pages} 页` : '',
                                  entry.installed ? '已安装' : '',
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </small>
                            </div>
                          </button>
                          <button
                            type="button"
                            class="ds-quick"
                            disabled={props.busy}
                            aria-label={`${action}：${entry.title}`}
                            data-tip={action}
                            onClick={() => (skill ? props.open(entry) : props.use(entry))}
                          >
                            {skill ? (
                              entry.installed ? (
                                <IconCheck size={16} />
                              ) : (
                                <IconChevron dir="right" size={16} />
                              )
                            ) : (
                              <IconPlus size={17} />
                            )}
                          </button>
                        </div>
                      )
                    }}
                  </For>
                </div>
              )}
            </Show>
          </Show>
        </div>
        <Show when={!result.error && result()}>
          {(data) => <Pager result={data()} go={(page) => change({ page })} />}
        </Show>
      </section>
    </>
  )
}
