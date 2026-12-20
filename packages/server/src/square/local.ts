/** 本机广场仅由已配对的工作台访问。原件与预览随条目一起提交和删除。 */
import { Database } from 'bun:sqlite'
import { mkdirSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { configDir } from '@qywork/runtime'
import {
  importSkills,
  inspectSquareSkill,
  skillDirectoryName,
  skillNamesInLayer,
} from '@qywork/tools'
import { json } from '../api/types.ts'

const MB = 1024 * 1024
const limits = { template: 80, example: 80, skill: 48, prompt: 0 }
const root = () => join(configDir(), 'square')
function openLibrary() {
  mkdirSync(root(), { recursive: true })
  const db = new Database(join(root(), 'square.sqlite3'), { create: true })
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS items (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, summary TEXT NOT NULL,
    category TEXT NOT NULL, prompt TEXT NOT NULL, skill TEXT NOT NULL, ext TEXT NOT NULL,
    pages INTEGER NOT NULL, size INTEGER NOT NULL, created INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS items_newest ON items(created DESC,id);
    CREATE INDEX IF NOT EXISTS items_kind ON items(kind,created DESC,id);
    CREATE INDEX IF NOT EXISTS items_category ON items(category,kind);
    CREATE INDEX IF NOT EXISTS items_title ON items(title COLLATE NOCASE,id);
    CREATE TABLE IF NOT EXISTS files (
    id TEXT REFERENCES items(id) ON DELETE CASCADE, page INTEGER, bytes BLOB NOT NULL,
    PRIMARY KEY (id,page));`)
  return db
}
interface Item {
  id: string
  kind: keyof typeof limits
  title: string
  summary: string
  category: string
  prompt: string
  skill: string
  ext: string
  pages: number
  size: number
  created: number
}
const error = (message: string, status = 422) => json({ message }, status)
const missing = () => error('资源已删除或不存在', 404)
let publishing = false
async function publish(db: Database, req: Request) {
  if (Number(req.headers.get('content-length')) > 81 * MB) return error('上传不能超过 80 MB', 413)
  const form = await req.formData().catch(() => null)
  if (!form) return error('无法读取发布内容')
  const text = (name: string) => String(form.get(name) ?? '').trim()
  const kind = text('kind') as Item['kind']
  const title = text('title'),
    summary = text('summary'),
    category = text('category'),
    prompt = text('prompt')
  if (
    !Object.hasOwn(limits, kind) ||
    !title ||
    title.length > 100 ||
    summary.length > 600 ||
    category.length > 32 ||
    prompt.length > 16000
  )
    return error('请检查标题、分类和内容长度')
  const file = form.get('file')
  let bytes: Uint8Array | null = null,
    ext = '',
    skill = ''
  let pages: string[] = []
  if (kind === 'prompt') {
    if (!prompt) return error('请填写提示词')
  } else {
    if (!(file instanceof File) || !file.size || file.size > limits[kind] * MB)
      return error(`请选择不超过 ${limits[kind]} MB 的文件`)
    ext = file.name.split('.').pop()?.toLowerCase() ?? ''
    bytes = new Uint8Array(await file.arrayBuffer())
    if (kind === 'skill') {
      if (ext !== 'zip' && ext !== 'md') return error('请上传 SKILL.md 或 ZIP 文件')
      try {
        skill = inspectSquareSkill(bytes, ext === 'zip')
      } catch (e) {
        return error(e instanceof Error ? e.message : '技能格式错误')
      }
    } else {
      if (ext !== 'pptx') return error('请上传 PPTX 文件')
      const res = await fetch('http://renderer:8080/preview', {
        method: 'POST',
        body: file,
        signal: AbortSignal.timeout(90000),
      }).catch(() => null)
      if (!res) return error('预览服务暂时不可用，请稍后重试', 503)
      const result = (await res.json().catch(() => null)) as {
        pages?: string[]
        message?: string
      } | null
      if (!res.ok || !result?.pages?.length) return error(result?.message ?? '无法生成预览')
      pages = result.pages
    }
  }
  req.signal.throwIfAborted()
  const id = crypto.randomUUID()
  db.transaction(() => {
    db.query('INSERT INTO items VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      id,
      kind,
      title,
      summary,
      category,
      prompt,
      skill,
      ext,
      pages.length,
      bytes?.length ?? 0,
      Date.now(),
    )
    const put = db.query('INSERT INTO files VALUES (?,?,?)')
    if (bytes) put.run(id, 0, bytes)
    for (const [i, data] of pages.entries()) put.run(id, i + 1, Buffer.from(data, 'base64'))
  })()
  return json({ id }, 201)
}

async function install(item: Item, bytes: Uint8Array, workspace: string) {
  const dir = await mkdtemp(join(root(), 'install-'))
  try {
    const zip = item.ext === 'zip'
    const source = join(dir, zip ? 'skill.zip' : skillDirectoryName(item.skill))
    if (!zip) mkdirSync(source)
    await writeFile(zip ? source : join(source, 'SKILL.md'), bytes)
    return await applySkill(workspace, source)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
async function applySkill(workspace: string, source: string) {
  const result = await importSkills(workspace, 'global', source)
  return result.ok ? json({ ok: true }) : error(result.failures.map((f) => f.error).join('；'), 409)
}

const orders = {
  newest: 'created DESC, id',
  oldest: 'created ASC, id DESC',
  title: 'title COLLATE NOCASE, id',
}
const pageSize = 24

/** 分类与类型统计独立于翻页。分类较多时可按名称检索，避免把整个目录发给前端。 */
function facets(db: Database, kind: string, term: string) {
  const counts = db
    .query<{ kind: string; n: number }, []>('SELECT kind, count(*) AS n FROM items GROUP BY kind')
    .all()
  const categories = db
    .query<{ category: string; n: number }, string[]>(
      `SELECT category, count(*) AS n FROM items WHERE category <> ''
     ${kind ? 'AND kind=?' : ''} ${term ? 'AND instr(lower(category),lower(?))>0' : ''}
     GROUP BY category ORDER BY n DESC, category LIMIT 51`,
    )
    .all(...[kind, term].filter(Boolean))
  return json({
    counts: Object.fromEntries(counts.map(({ kind, n }) => [kind, n])),
    categories: categories.slice(0, 50),
    more: categories.length > 50,
  })
}

async function catalog(db: Database, params: URLSearchParams, workspace: string) {
  const kind = params.get('kind') ?? ''
  const category = params.get('category') ?? ''
  const q = params.get('q')?.trim() ?? ''
  const order = params.get('sort') ?? 'newest'
  const requested = Number(params.get('page') ?? 1)
  if (
    (kind && !Object.hasOwn(limits, kind)) ||
    !Object.hasOwn(orders, order) ||
    category.length > 32 ||
    q.length > 200 ||
    !Number.isSafeInteger(requested) ||
    requested < 1
  )
    return error('请检查筛选条件和页码')
  if (params.has('facets')) return facets(db, kind, q)
  const clauses: string[] = []
  const args: string[] = []
  if (kind) {
    clauses.push('kind=?')
    args.push(kind)
  }
  if (category) {
    clauses.push('category=?')
    args.push(category)
  }
  if (q) {
    const fields = ['title', 'category', 'summary', 'skill', 'prompt']
    // SQLite 的 lower 只转换 ASCII；中文搜索不必逐条复制长正文。
    const fold = /[a-z]/i.test(q)
    const matches = fields.map((field) =>
      fold ? `instr(lower(${field}),lower(?))>0` : `instr(${field},?)>0`,
    )
    clauses.push(`(${matches.join(' OR ')})`)
    args.push(...fields.map(() => q))
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''
  const total =
    db.query<{ n: number }, string[]>(`SELECT count(*) AS n FROM items ${where}`).get(...args)?.n ??
    0
  if (!total) return json({ total, page: 1, pageSize, items: [] })
  const page = Math.min(requested, Math.ceil(total / pageSize))
  const rows = db
    .query<
      Pick<Item, 'id' | 'kind' | 'title' | 'category' | 'pages' | 'summary' | 'skill'>,
      (string | number)[]
    >(
      `SELECT id,kind,title,category,pages,skill,
       substr(coalesce(nullif(summary,''),nullif(prompt,''),skill),1,120) AS summary
     FROM items ${where} ORDER BY ${orders[order as keyof typeof orders]} LIMIT ? OFFSET ?`,
    )
    .all(...args, pageSize, (page - 1) * pageSize)
  const installed = rows.some((row) => row.kind === 'skill')
    ? await skillNamesInLayer(workspace, 'global')
    : null
  return json({
    total,
    page,
    pageSize,
    items: rows.map(({ skill, ...row }) => ({ ...row, installed: installed?.has(skill) ?? false })),
  })
}

export async function localSquare(url: URL, req: Request, workspace: string) {
  const [, section, id, action, ...extra] = url.pathname.slice('/api/square'.length).split('/')
  if (section !== 'library' || extra.length) return missing()
  const db = openLibrary()
  try {
    if (!id) {
      if (req.method === 'GET') return await catalog(db, url.searchParams, workspace)
      if (req.method !== 'POST') return missing()
      if (publishing) return error('另一个资源正在发布，请稍后重试', 409)
      publishing = true
      try {
        return await publish(db, req)
      } finally {
        publishing = false
      }
    }
    const item = db.query<Item, [string]>('SELECT * FROM items WHERE id=?').get(id)
    if (!item) return missing()
    if (req.method === 'GET' && !action) {
      const installed =
        item.kind === 'skill' && (await skillNamesInLayer(workspace, 'global')).has(item.skill)
      return json({ ...item, installed })
    }
    if (req.method === 'DELETE' && !action) {
      db.query('DELETE FROM items WHERE id=?').run(id)
      return json({ ok: true })
    }
    const page = action === 'page' ? Number(url.searchParams.get('n')) : 0
    if (action === 'page' && (!Number.isInteger(page) || page < 1 || page > item.pages))
      return missing()
    const file = db
      .query<{ bytes: Uint8Array }, [string, number]>(
        'SELECT bytes FROM files WHERE id=? AND page=?',
      )
      .get(id, page)
    if (!file) return missing()
    if (req.method === 'GET' && (action === 'page' || action === 'download')) {
      return new Response(file.bytes, {
        headers: {
          'Content-Type': page ? 'image/jpeg' : 'application/octet-stream',
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
          ...(!page
            ? { 'Content-Disposition': `attachment; filename="resource.${item.ext}"` }
            : {}),
        },
      })
    }
    if (req.method === 'POST' && action === 'use' && item.ext === 'pptx') {
      const name = `Deckivo-${item.id.slice(0, 8)}-${crypto.randomUUID().slice(0, 8)}.pptx`
      await writeFile(join(workspace, name), file.bytes, { flag: 'wx' })
      return json({ name })
    }
    if (req.method === 'POST' && action === 'install' && item.kind === 'skill')
      return await install(item, file.bytes, workspace)
    return missing()
  } finally {
    db.close()
  }
}
