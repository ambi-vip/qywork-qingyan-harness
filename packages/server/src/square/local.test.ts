/** 本机广场发布、持久化、安装与删除。测试预载已隔离数据目录。 */
import { expect, test } from 'bun:test'
import { tmpdir } from 'node:os'
import { localSquare } from './local.ts'

function call(path = '', init?: RequestInit) {
  const url = new URL(`http://localhost/api/square/library${path}`)
  return localSquare(url, new Request(url.href, init), tmpdir())
}

async function publish(body: FormData) {
  const response = await call('', { method: 'POST', body })
  expect(response.status).toBe(201)
  return (await response.json()) as { id: string }
}

test('无云端账号时可重新打开本机提示词，删除后不再展示', async () => {
  const body = new FormData()
  body.set('kind', 'prompt')
  body.set('title', '月度复盘')
  expect((await call('', { method: 'POST', body })).status).toBe(422)
  body.set('prompt', '整理本月项目进展')
  const { id } = await publish(body)
  expect(await (await call(`/${id}`)).json()).toEqual(
    expect.objectContaining({ id, prompt: '整理本月项目进展' }),
  )
  expect((await call(`/${id}`, { method: 'DELETE' })).status).toBe(200)
  expect(await (await call()).json()).toMatchObject({ total: 0, items: [] })
  expect((await call(`/${id}`)).status).toBe(404)
})

test('技能安装拒绝覆盖同名项，删除资源不影响已安装的副本', async () => {
  const body = new FormData()
  body.set('kind', 'skill')
  body.set('title', '提纲')
  body.set('file', new File(['无效技能'], 'SKILL.md'))
  expect((await call('', { method: 'POST', body })).status).toBe(422)
  const content = '---\nname: deckivo-test\ndescription: 生成演示文稿提纲\n---\n整理提纲。'
  body.set('file', new File([content], 'SKILL.md'))
  const { id } = await publish(body)
  expect(await (await call(`/${id}/download`)).text()).toBe(content)
  expect((await call(`/${id}/install`, { method: 'POST' })).status).toBe(200)
  expect((await call(`/${id}/install`, { method: 'POST' })).status).toBe(409)
  await call(`/${id}`, { method: 'DELETE' })
  expect((await call(`/${id}/download`)).status).toBe(404)
  const { id: other } = await publish(body)
  expect(await (await call()).json()).toMatchObject({ items: [{ id: other, installed: true }] })
  await call(`/${other}`, { method: 'DELETE' })
})

test('目录稳定分页，按类型和分类搜索正文，列表只返回摘要', async () => {
  const ids: string[] = []
  try {
    for (let i = 0; i < 25; i++) {
      const body = new FormData()
      body.set('kind', 'prompt')
      body.set('title', 'A')
      body.set('category', i ? '汇报' : '培训')
      body.set('prompt', '测'.repeat(300) + (i ? 'PPT' : 'PPT%_'))
      ids.push((await publish(body)).id)
    }
    const list = async (params: string) =>
      (await (await call(`?${params}`)).json()) as {
        total: number
        page: number
        items: { id: string; summary: string }[]
      }
    const first = await list('sort=title')
    const last = await list('sort=title&page=2')
    expect(first.total).toBe(25)
    expect(first.items).toHaveLength(24)
    expect(first.items[0]).not.toHaveProperty('prompt')
    expect(first.items[0]?.summary).toHaveLength(120)
    expect([...first.items, ...last.items].map((x) => x.id)).toEqual([...ids].sort())
    expect(await list('facets=1&kind=prompt&q=培')).toMatchObject({
      counts: { prompt: 25 },
      categories: [{ category: '培训', n: 1 }],
    })
    expect(await list('kind=prompt&q=ppt%25_&category=培训')).toMatchObject({
      total: 1,
      items: [{ id: ids[0] }],
    })
    expect((await list('category=汇报&q=ppt%25_')).total).toBe(0)
    await call(`/${ids.pop()}`, { method: 'DELETE' })
    expect((await list('page=2')).page).toBe(1)
    for (const bad of ['kind=unknown', 'page=-1', 'page=1.5', 'sort=constructor']) {
      expect((await call(`?${bad}`)).status).toBe(422)
    }
  } finally {
    for (const id of ids) await call(`/${id}`, { method: 'DELETE' })
  }
})
