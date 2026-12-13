import { useEffect, useRef, useState } from 'react'

const uid = prefix => prefix + crypto.randomUUID().replaceAll('-', '').slice(0, prefix === 'wb_' ? 12 : 10)
const selected = api => api ? api.getSceneElements().filter(e => api.getAppState().selectedElementIds[e.id]).map(e => e.id) : []
const buttonStyle = { cursor:'pointer', border:'1px solid #aaa', borderRadius:6, padding:'6px 9px', background:'var(--color-surface-low, #eee)', color:'var(--color-on-surface, #222)' }

export function useBoard(doc, api, readOnly) {
  const [board, setBoard] = useState(() => doc.value.board || null)
  const [open, setOpen] = useState(false), [unread, setUnread] = useState(() => (doc.value.board?.messages || []).some(m => m.role === 'ai')), [refs, setRefs] = useState([])
  const boardRef = useRef(board), openRef = useRef(open), input = useRef(null)
  boardRef.current = board; openRef.current = open
  const change = value => { const next = typeof value === 'function' ? value(doc.value.board) : value; doc.change({ ...doc.value, board:next }); setBoard(next); boardRef.current = next }
  useEffect(() => { if (!doc.value.board?.id && !readOnly) change({ id:uid('wb_'), agent:{mode:'note'}, messages:[] }) }, [doc, readOnly])
  useEffect(() => { const subscription = doc.onReplace(scene => {
    const next = scene.board || null, oldIds = new Set((boardRef.current?.messages || []).map(m=>m.id))
    if (!openRef.current && next?.messages?.some(m=>m.role==='ai'&&!oldIds.has(m.id))) { setUnread(true); api?.setToast({message:'白板收到一条 AI 回复',closable:true}) }
    setBoard(next); boardRef.current=next
  }); return () => subscription.dispose() }, [doc,api])
  const attach = () => { const ids=selected(api);if(!ids.length)return;setRefs(ids);setOpen(true);setUnread(false);setTimeout(()=>input.current?.focus(),0) }
  useEffect(() => {
    if (readOnly) return
    const key = event => { if(event.ctrlKey && event.key==='Enter' && selected(api).length) {event.preventDefault();attach()} }
    document.addEventListener('keydown',key)
    const observer = new MutationObserver(() => { const menu=document.querySelector('ul.context-menu'); if(!menu || menu.querySelector('[data-ai-send]') || !selected(api).length)return;let item=document.createElement('li');item.dataset.aiSend='true';item.textContent='🤖 发送给 AI…';item.className=menu.querySelector('li')?.className||'';item.style.cursor='pointer';item.style.padding='8px 12px';item.addEventListener('click',()=>{document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));attach()});menu.prepend(item) })
    observer.observe(document.body,{childList:true,subtree:true}); return ()=>{document.removeEventListener('keydown',key);observer.disconnect()}
  },[api,readOnly])
  return {board,change,open,setOpen,unread,setUnread,refs,setRefs,input,attach}
}

export function AiButton({state}) { return <button style={{...buttonStyle,position:'relative'}} onClick={()=>{state.setOpen(!state.open);state.setUnread(false)}}>🤖 AI {state.unread && <span style={{color:'#e03131'}}>●</span>}</button> }

export function AiDrawer({state,api,readOnly}) {
  const [targets,setTargets]=useState([]), [text,setText]=useState(''), [status,setStatus]=useState({}), [error,setError]=useState(''), [agentState,setAgentState]=useState('')
  const target=state.board?.agent || {mode:'note'}
  useEffect(()=>{ if(!state.open)return; window.orca.plugin.request('board.targets',{}).then(r=>setTargets(r.agents||[]),e=>setError(e.message)) },[state.open])
  useEffect(()=>{const sub=window.orca.plugin.on('board.agentState',event=>{if(event?.terminalId===target.terminalId)setAgentState(event.state)});return()=>sub.dispose()},[target.terminalId])
  if(!state.open)return null
  const choice = target.mode==='note'?'note':target.terminalId ? 'terminal:'+target.terminalId : 'launch:'+target.agent
  const bind=async value=>{let next=value==='note'?{mode:'note'}:value.startsWith('terminal:')?{terminalId:value.slice(9),agent:targets.find(a=>a.terminalId===value.slice(9))?.agent||null}:{agent:value.slice(7)};try{await window.orca.plugin.request('board.bind',{boardId:state.board.id,target:next});state.change(b=>({...b,agent:next}))}catch(e){setError(e.message)}}
  const send=async()=>{if(!text.trim()||readOnly||!state.board?.id)return;const msg={id:uid('m_'),role:'user',text:text.trim(),at:Date.now(),refs:state.refs};state.change(b=>({...b,messages:[...(b.messages||[]),msg]}));setText('');state.setRefs([]);setError('');setStatus(s=>({...s,[msg.id]:'发送中'}));try{let result=await window.orca.plugin.request('board.ask',{boardId:state.board.id,messageId:msg.id,text:msg.text,refs:msg.refs,target},{timeoutMs:12000});setStatus(s=>({...s,[msg.id]:({sent:'已发送',queued:'已排队（重启后请重新发送）',noted:'已留言',launched:'已启动'})[result.status]||result.status}));if(result.saved===false)setError('白板尚未保存，智能体可能暂时读不到消息，请保存后核对。');if(result.terminalId && !target.terminalId)state.change(b=>({...b,agent:{terminalId:result.terminalId,agent:target.agent}}))}catch(e){setStatus(s=>({...s,[msg.id]:'发送失败'}));setError(e.message)}}
  const focus = refs => {const elements=api?.getSceneElements().filter(e=>refs?.includes(e.id))||[];if(!elements.length)return;api.updateScene({appState:{selectedElementIds:Object.fromEntries(elements.map(e=>[e.id,true]))}});api.scrollToContent(elements,{fitToContent:true,animate:true})}
  return <aside style={{position:'absolute',zIndex:100,top:0,right:0,bottom:0,width:340,maxWidth:'95%',display:'flex',flexDirection:'column',background:'var(--color-surface-low, #fff)',color:'var(--color-on-surface, #222)',boxShadow:'-3px 0 14px #0003',padding:12,gap:10}}>
    <header style={{display:'flex',gap:6,alignItems:'center'}}><strong>🤖 AI 白板</strong><button style={buttonStyle} onClick={()=>state.setOpen(false)}>收起</button></header>
    <select value={choice} onChange={e=>bind(e.target.value)} disabled={readOnly}><option value="note">📝 只留言</option>{targets.map(a=><option key={a.terminalId} value={'terminal:'+a.terminalId}>{a.title||a.agent||a.terminalId} · {a.state}</option>)}{['claude','codex','antigravity'].map(a=><option key={a} value={'launch:'+a}>新开 {a}</option>)}</select>
    <small>{agentState ? `状态：${agentState}`:'原生对话请选“只留言”，之后让 AI 读取白板。'}</small>
    <div style={{flex:1,overflowY:'auto',display:'flex',flexDirection:'column',gap:8}}>{(state.board?.messages||[]).map(m=><div key={m.id} style={{padding:8,borderRadius:8,background:m.role==='ai'?'#d0ebff':'#e9ecef',color:'#222',whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}><strong>{m.role==='ai'?'AI':'你'}</strong> {m.text}{m.refs?.length>0 && <button style={buttonStyle} onClick={()=>focus(m.refs)}>查看 {m.refs.length} 个图形</button>}{status[m.id]&&<small style={{display:'block'}}>{status[m.id]}</small>}</div>)}</div>
    {state.refs.length>0 && <div>📎 附带 {state.refs.length} 个选中元素 <button style={buttonStyle} onClick={()=>state.setRefs([])}>✕</button></div>}
    {error && <div role="alert" style={{color:'#d22'}}>{error}</div>}
    <textarea ref={state.input} value={text} disabled={readOnly} placeholder="输入消息；Enter 发送，Shift+Enter 换行" onChange={e=>setText(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send()}}} rows={3} />
    <button style={buttonStyle} disabled={readOnly||!text.trim()} onClick={send}>发送</button>
  </aside>
}
