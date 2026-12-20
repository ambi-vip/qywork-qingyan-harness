import { createSignal, For, onCleanup, Show } from 'solid-js'
import { closeOnBack } from '../../lib/back-stack.ts'
import { client } from '../../lib/store/client.ts'
import { askInChat, holdOverlay, invalidateExtensions } from '../../lib/store/index.ts'
import { formatBytes, setSquareOpen } from '../../lib/store/square.ts'
import { IconChevron, IconX } from '../Icons.tsx'
import './local-square.css'

import { LocalCatalog } from './LocalCatalog.tsx'
import {
  type Card,
  deck,
  type Entry,
  endpoint,
  type Kind,
  labels,
  Page,
  path,
} from './LocalResource.tsx'

const close = () => setSquareOpen(false)

function Publish(props: { kind: Kind; submit: (form: FormData) => void; busy: boolean }) {
  return (
    <form
      class="ds-form"
      onSubmit={(e) => {
        e.preventDefault()
        props.submit(new FormData(e.currentTarget))
      }}
    >
      <input type="hidden" name="kind" value={props.kind} />
      <label>
        标题
        <input required name="title" maxlength={100} placeholder="资源名称" />
      </label>
      <label>
        分类
        <input name="category" maxlength={32} placeholder="商务汇报、教育培训等" />
      </label>
      <label>
        简介
        <textarea name="summary" maxlength={600} rows={2} placeholder="适用场景、内容和使用建议" />
      </label>
      <Show when={props.kind !== 'prompt'}>
        <label>
          {deck(props.kind)
            ? 'PPTX 文件 · 最多 80 MB，100 页'
            : 'SKILL.md 或单个技能 ZIP · 最多 48 MB'}
          <input
            type="file"
            required
            name="file"
            accept={deck(props.kind) ? '.pptx' : '.md,.zip'}
          />
        </label>
      </Show>
      <Show when={props.kind !== 'skill'}>
        <label>
          {props.kind === 'prompt' ? '提示词' : '创作提示词（可选）'}
          <textarea
            name="prompt"
            rows={5}
            required={props.kind === 'prompt'}
            maxlength={16000}
            placeholder="填写希望模型执行的任务"
          />
        </label>
      </Show>
      <button class="btn-primary" type="submit" disabled={props.busy}>
        {props.busy ? (deck(props.kind) ? '正在生成预览…' : '正在发布…') : '立即发布'}
      </button>
    </form>
  )
}

export default function LocalSquare() {
  holdOverlay(() => true)
  const [kind, setKind] = createSignal<Kind>('template')
  const [item, select] = createSignal<Entry>()
  const [publishing, publish] = createSignal(false)
  const [busy, setBusy] = createSignal(false)
  const [message, setMessage] = createSignal('')
  const [revision, refresh] = createSignal(0)
  const browsing = () => !item() && !publishing()
  let trigger: HTMLElement | null = null
  const remember = () => {
    trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
  }
  const back = () => {
    if (busy()) return
    if (browsing()) return close()
    setMessage('')
    publish(false)
    select(undefined)
    trigger?.focus({ preventScroll: true })
  }
  closeOnBack(() => !browsing(), back)
  const handleEscape = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      back()
    }
  }
  window.addEventListener('keydown', handleEscape)
  onCleanup(() => window.removeEventListener('keydown', handleEscape))
  async function run(fn: () => Promise<void>) {
    if (busy()) return
    setBusy(true)
    setMessage('')
    try {
      await fn()
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  const submit = (form: FormData) =>
    run(async () => {
      const res = await client.raw(endpoint, { method: 'POST', body: form })
      if (!res.ok)
        throw new Error(
          (await res.json().catch(() => null))?.message ?? `上传失败（${res.status}）`,
        )
      const result = await res.json()
      publish(false)
      refresh((n) => n + 1)
      select(await client.api<Entry>(`${endpoint}/${result.id}`))
    })
  const open = (entry: Card) => {
    remember()
    return run(async () => {
      select(await client.api<Entry>(path(entry)))
    })
  }
  const use = (card: Card | Entry) =>
    run(async () => {
      const entry = 'prompt' in card ? card : await client.api<Entry>(path(card))
      let text = entry.prompt
      if (deck(entry.kind)) {
        const { name } = await client.api<{ name: string }>(`${path(entry)}/use`, {
          method: 'POST',
        })
        text = `请先读取当前项目中的「${name}」，沿用这份演示文稿的版式和视觉风格制作新的可编辑 PPTX，另存为新文件。\n${entry.prompt}\n主题与要求：`
      }
      askInChat(text)
      close()
    })
  const download = (entry: Entry) =>
    run(async () => {
      const res = await client.raw(`${path(entry)}/download`)
      if (!res.ok) throw new Error('下载失败，请刷新后重试')
      const a = document.createElement('a')
      a.href = URL.createObjectURL(await res.blob())
      a.download = entry.ext === 'md' ? 'SKILL.md' : `${entry.title}.${entry.ext}`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 10000)
    })
  return (
    <>
      <button
        class="backdrop-close"
        type="button"
        aria-label="关闭创作广场"
        onClick={() => !busy() && close()}
      />
      <div class="sheet-backdrop pass-through">
        <div role="dialog" aria-modal="true" aria-label="创作广场" class="deckivo-square">
          <Show when={message()}>
            <output class="ds-message">{message()}</output>
          </Show>
          <div class="ds-browser" hidden={!browsing()}>
            <LocalCatalog
              revision={revision()}
              busy={busy()}
              open={open}
              use={use}
              close={close}
              publish={(k) => {
                remember()
                setMessage('')
                setKind(k || 'template')
                publish(true)
              }}
            />
          </div>
          <Show when={!browsing()}>
            <header>
              <button class="btn-ghost" type="button" disabled={busy()} onClick={back}>
                <IconChevron dir="left" size={15} />
                返回广场
              </button>
              <strong>{publishing() ? '发布资源' : item()?.title}</strong>
              <button
                type="button"
                class="btn-ghost"
                disabled={busy()}
                aria-label="关闭"
                onClick={close}
              >
                <IconX size={17} />
              </button>
            </header>
            <div class="ds-scroll ds-inner">
              <Show when={publishing()}>
                <nav class="ds-publish-types">
                  <For each={Object.keys(labels) as Kind[]}>
                    {(k) => (
                      <button
                        type="button"
                        disabled={busy()}
                        aria-pressed={kind() === k}
                        onClick={() => setKind(k)}
                      >
                        {labels[k]}
                      </button>
                    )}
                  </For>
                </nav>
                <Show keyed when={kind()}>
                  {(k) => <Publish kind={k} busy={busy()} submit={submit} />}
                </Show>
              </Show>
              <Show when={item()}>
                {(entry) => (
                  <article class="ds-detail">
                    <div class="ds-actions">
                      <Show
                        when={entry().kind === 'skill'}
                        fallback={
                          <button
                            type="button"
                            class="btn-primary"
                            disabled={busy()}
                            onClick={() => use(entry())}
                          >
                            {entry().pages ? '使用模板创作' : '使用提示词'}
                          </button>
                        }
                      >
                        <button
                          type="button"
                          class="btn-primary"
                          disabled={busy() || entry().installed}
                          onClick={() =>
                            run(async () => {
                              await client.api(`${path(entry())}/install`, { method: 'POST' })
                              invalidateExtensions()
                              select({ ...entry(), installed: true })
                              refresh((n) => n + 1)
                              setMessage('技能已安装，可在技能设置中管理。')
                            })
                          }
                        >
                          {entry().installed ? '已安装' : '安装全局技能'}
                        </button>
                      </Show>
                      <Show when={entry().prompt}>
                        <button
                          type="button"
                          class="btn-ghost"
                          onClick={() =>
                            run(async () => {
                              await navigator.clipboard.writeText(entry().prompt)
                              setMessage('已复制提示词')
                            })
                          }
                        >
                          复制提示词
                        </button>
                      </Show>
                      <Show when={entry().size}>
                        <button
                          type="button"
                          class="btn-ghost"
                          disabled={busy()}
                          onClick={() => download(entry())}
                        >
                          下载原件 · {formatBytes(entry().size)}
                        </button>
                      </Show>
                      <button
                        type="button"
                        class="btn-ghost"
                        disabled={busy()}
                        onClick={() => {
                          if (confirm(`确认从广场删除「${entry().title}」及其全部预览？`))
                            void run(async () => {
                              await client.api(path(entry()), { method: 'DELETE' })
                              select(undefined)
                              refresh((n) => n + 1)
                            })
                        }}
                      >
                        删除
                      </button>
                    </div>
                    <p>
                      {[entry().category, entry().summary, entry().skill]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    <Show when={entry().prompt}>
                      <pre>{entry().prompt}</pre>
                    </Show>
                    <For each={Array.from({ length: entry().pages }, (_, i) => i + 1)}>
                      {(n) => (
                        <figure>
                          <Page item={entry()} n={n} />
                          <figcaption>
                            {n} / {entry().pages}
                          </figcaption>
                        </figure>
                      )}
                    </For>
                  </article>
                )}
              </Show>
            </div>
          </Show>
        </div>
      </div>
    </>
  )
}
