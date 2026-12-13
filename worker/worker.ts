import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const home = path.join(process.env.APPDATA || '', 'orca-whiteboard')
const registry = path.join(home, 'registry.json')
const boardId = () => 'wb_' + crypto.randomBytes(9).toString('base64url')
const readRegistry = () => { try { return JSON.parse(fs.readFileSync(registry, 'utf8')) } catch (error: any) { if (error.code === 'ENOENT') return {}; throw error } }
function register(id: string, file: string) {
  fs.mkdirSync(home, { recursive: true })
  const data = readRegistry(); data[id] = file
  const tmp = registry + '.' + crypto.randomBytes(6).toString('hex') + '.tmp'
  try { fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { flag: 'wx' }); fs.renameSync(tmp, registry) } finally { if (fs.existsSync(tmp)) fs.unlinkSync(tmp) }
}
function fileHasId(file: string, id: string) { try { return JSON.parse(fs.readFileSync(file, 'utf8')).orcaBoard?.id === id } catch { return false } }

export default function activate(orca: any) {
  const call = (method: string, params: any = {}) => orca.host.call(method, params)
  const queues = new Map<string, string[]>()
  async function workspace() {
    const context = await call('workspace.readContext')
    if (!context?.workspaceId) throw new Error('没有当前工作区')
    const list = await call('workspace.list')
    const row = list.workspaces.find((w: any) => w.id === context.workspaceId && (!w.hostId || w.hostId === 'local'))
    if (!row?.path) throw new Error('找不到本地工作区路径')
    return { id: context.workspaceId, path: row.path }
  }
  async function resolve(id: string) {
    if (!/^wb_[A-Za-z0-9_-]{12}$/.test(id)) throw new Error('无效的白板 ID')
    const known = readRegistry()[id]
    if (known && fileHasId(known, id)) return known
    const ws = await workspace(); let visited = 0; const pending = [{ dir: ws.path, depth: 0 }]
    while (pending.length && visited < 5000) {
      const { dir, depth } = pending.shift()!; let entries: fs.Dirent[]
      try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { continue }
      for (const entry of entries) {
        if (++visited > 5000) break
        const file = path.join(dir, entry.name)
        if (entry.isDirectory() && depth < 6 && !['node_modules', '.git'].includes(entry.name)) pending.push({ dir: file, depth: depth + 1 })
        else if (entry.isFile() && /\.excalidraw(?:\.json)?$/i.test(entry.name) && fileHasId(file, id)) { register(id, file); return file }
      }
    }
    throw new Error('not_found：请先保存一次（Ctrl+S）')
  }
  async function makeBoard() {
    const ws = await workspace(), dir = path.join(ws.path, 'boards'); fs.mkdirSync(dir, { recursive: true })
    const id = boardId(), d = new Date(), stamp = d.getFullYear().toString()+String(d.getMonth()+1).padStart(2,'0')+String(d.getDate()).padStart(2,'0')+'-'+String(d.getHours()).padStart(2,'0')+String(d.getMinutes()).padStart(2,'0')
    let file = path.join(dir, `白板-${stamp}.excalidraw`), suffix = 2
    while (fs.existsSync(file)) file = path.join(dir, `白板-${stamp}-${suffix++}.excalidraw`)
    const template: any = {type:'excalidraw',version:2,source:'https://excalidraw.com',elements:[],appState:{gridSize:null,viewBackgroundColor:'#ffffff'},files:{}}
    template.orcaBoard = { id, agent: null, messages: [] }; fs.writeFileSync(file, JSON.stringify(template, null, 2), { flag: 'wx' }); register(id, file)
    await call('editor.open', { workspaceId: ws.id, path: path.relative(ws.path, file).split(path.sep).join('/') }); return { path: file }
  }
  orca.panels.handle('board.targets', async () => ({ agents: (await call('agents.list')).agents.filter((a: any) => a.terminalId), launchable: ['claude', 'codex', 'antigravity'] }))
  orca.panels.handle('board.bind', async ({ target }: any) => { if (!target || (!target.terminalId && target.mode !== 'note' && !['claude','codex','antigravity'].includes(target.agent))) throw new Error('请选择有效目标'); return { ok: true } })
  orca.panels.handle('board.ask', async ({ boardId: id, messageId, text, refs, target }: any) => {
    if (!/^m_[\w-]+$/.test(messageId) || typeof text !== 'string' || !Array.isArray(refs)) throw new Error('无效消息')
    const file = await resolve(id)
    let saved = false
    for (let i=0; i<40; i++) { try { saved = JSON.parse(fs.readFileSync(file,'utf8')).orcaBoard?.messages?.some((m:any)=>m.id===messageId) === true } catch {} if (saved) break; await new Promise(r=>setTimeout(r,100)) }
    if (target?.mode === 'note') return { status: 'noted', saved }
    const script = path.join(process.env.USERPROFILE || '', '.agents', 'skills', 'whiteboard', 'board.mjs')
    const prompt = `[白板] 文件: ${file} | 消息: ${messageId} | 选中: ${refs.length} 个元素 | 内容: ${text.replace(/[\x00-\x1f\x7f\u2028\u2029]+/g,' ')} ${saved?'':'| 白板可能还没保存 '}—— 请运行 node "${script}" read "${file}"，按 whiteboard skill 处理，最后运行 board.mjs say "${file}" --reply ${messageId} "你的回复"。`
    if (target?.terminalId) {
      const agents = (await call('agents.list')).agents, agent = agents.find((a:any)=>a.terminalId===target.terminalId)
      if (!agent) throw new Error('绑定的终端智能体不在当前工作区，请重新选择')
      if (agent.state === 'blocked' || agent.state === 'waiting') throw new Error('智能体正在等待人工输入，请先处理后重新发送')
      if (agent.state === 'working') { const queue=queues.get(target.terminalId)||[];queue.push(prompt);queues.set(target.terminalId,queue);return { status:'queued', terminalId:target.terminalId, saved } }
      const sent = await call('terminal.sendText',{terminalId:target.terminalId,text:prompt,enter:true})
      if (!sent.accepted) throw new Error('终端没有接受消息')
      return {status:'sent',terminalId:target.terminalId,saved}
    }
    if (!['claude','codex','antigravity'].includes(target?.agent)) throw new Error('请选择智能体或只留言')
    const ws=await workspace(), launched=await call('agent.launch',{workspaceId:ws.id,agent:target.agent,prompt})
    return {status:'launched',terminalId:launched.terminalId,saved}
  })
  orca.panels.handle('board.new', makeBoard)
  orca.commands.register('whiteboard.new', makeBoard)
  orca.events.on('agent.status.changed', async (event:any) => {
    orca.panels.post('board.agentState',{terminalId:event.terminalId || null,state:event.state})
    if (!event.terminalId || event.state!=='done') return
    const queue=queues.get(event.terminalId); if (!queue?.length) return
    const prompt=queue[0]
    try { const sent=await call('terminal.sendText',{terminalId:event.terminalId,text:prompt,enter:true}); if(sent.accepted) { queue.shift(); if(!queue.length)queues.delete(event.terminalId) } }
    catch (error) { console.error('白板消息排队发送失败', error) }
  })
}
