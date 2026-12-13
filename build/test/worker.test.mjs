import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

test('worker creates and resolves boards, preserves note messages and sends only to safe terminal states', async () => {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'orca-board-worker-'));const old=process.env.APPDATA;process.env.APPDATA=root
  try {
    const {default:activate}=await import('../../worker/worker.ts');const handlers={},commands={},events={},sent=[];let state='done'
    const api={panels:{handle:(n,f)=>handlers[n]=f,post:()=>{}},commands:{register:(n,f)=>commands[n]=f},events:{on:(n,f)=>events[n]=f},host:{call:async(name,args)=>({
      'workspace.readContext':()=>({workspaceId:'w'}), 'workspace.list':()=>({workspaces:[{id:'w',path:root,hostId:'local'}]}),
      'editor.open':()=>{assert(!path.isAbsolute(args.path));return {opened:true}}, 'agents.list':()=>({agents:[{terminalId:'t',title:'测试',agent:'codex',state}]}),
      'terminal.sendText':()=>{sent.push(args);return {accepted:true}}, 'agent.launch':()=>({terminalId:'new-t'})
    }[name]())}}
    activate(api);let made=await handlers['board.new']();let s=JSON.parse(fs.readFileSync(made.path));assert.match(s.orcaBoard.id,/^wb_/)
    const msg={id:'m_test',role:'user',text:'测试',at:1};s.orcaBoard.messages.push(msg);fs.writeFileSync(made.path,JSON.stringify(s));let input={boardId:s.orcaBoard.id,messageId:msg.id,text:'第一行\n第二行',refs:[],target:{mode:'note'}}
    assert.equal((await handlers['board.ask'](input)).status,'noted');assert.equal((await handlers['board.ask']({...input,target:{terminalId:'t'}})).status,'sent');assert(!sent[0].text.includes('\n'))
    state='blocked';await assert.rejects(()=>handlers['board.ask']({...input,target:{terminalId:'t'}}),/人工输入/)
    state='working';assert.equal((await handlers['board.ask']({...input,target:{terminalId:'t'}})).status,'queued');assert.equal(sent.length,1);await events['agent.status.changed']({terminalId:'t',state:'done'});assert.equal(sent.length,2)
  } finally {process.env.APPDATA=old;fs.rmSync(root,{recursive:true,force:true})}
})
