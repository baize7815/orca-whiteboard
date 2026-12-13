import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

test('new, say, read and apply retain board messages and IDs', () => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'orca-board-cli-')), file=path.join(dir,'board.excalidraw'), script=path.resolve('board.mjs')
  const fakePlugin=path.join(dir,'orca','plugins','stablyai.orca-excalidraw'), hash='a'.repeat(64);fs.mkdirSync(path.join(fakePlugin,hash,'templates'),{recursive:true});fs.writeFileSync(path.join(fakePlugin,'current'),hash);fs.copyFileSync(path.resolve('../templates/empty.excalidraw'),path.join(fakePlugin,hash,'templates','empty.excalidraw'))
  const env={...process.env,APPDATA:dir};const run=(...args)=>execFileSync(process.execPath,[script,...args],{encoding:'utf8',env})
  try {
    run('new',file); let s=JSON.parse(fs.readFileSync(file,'utf8'));assert.match(s.orcaBoard.id,/^wb_[\w-]{12}$/)
    s.orcaBoard.messages.push({id:'m_question',role:'user',text:'怎么画？',at:1,refs:[]});fs.writeFileSync(file,JSON.stringify(s))
    assert.match(run('read',file),/⚠️ 未回复.*怎么画？/)
    run('say',file,'--reply','m_question','中文回复 😀');let after=JSON.parse(fs.readFileSync(file,'utf8'));assert.equal(after.orcaBoard.messages[1].text,'中文回复 😀');assert.equal(after.orcaBoard.messages[1].replyTo,'m_question')
    assert.doesNotMatch(run('read',file),/⚠️ 未回复/)
    execFileSync(process.execPath,[script,'apply',file,'-'],{encoding:'utf8',env,input:JSON.stringify([{op:'add_node',text:'步骤'}])});after=JSON.parse(fs.readFileSync(file,'utf8'));assert.equal(after.orcaBoard.messages.length,2)
  } finally { fs.rmSync(dir,{recursive:true,force:true}) }
})
