// Run from any agent cwd. Only accept an active BotStack installation.
const {execFileSync}=require('node:child_process'),{join,isAbsolute}=require('node:path'),{homedir}=require('node:os'),{pathToFileURL}=require('node:url')
const list=JSON.parse(execFileSync(process.env.ORCA_CLI_COMMAND||'orca',['plugin','list','--environment','local','--json'],{timeout:8000})).result.plugins
const found=list.filter(p=>['local.botstack','129812278.botstack','ricardo121380.botstack'].includes(p.pluginKey.toLowerCase())&&['running','idle'].includes(p.status)&&(p.repository==='https://github.com/Ricardo121380/botstack'))
if(found.length!==1)throw Error('Expected one active BotStack plugin')
const p=found[0], base=process.platform==='darwin'?join(homedir(),'Library','Application Support','orca'):join(process.env.APPDATA||process.env.XDG_CONFIG_HOME||join(homedir(),'.config'),'orca')
const entry=p.isDev?JSON.parse(execFileSync(process.env.ORCA_CLI_COMMAND||'orca',['plugin','dev','request',p.pluginKey,'entry','--data','{}','--environment','local','--json'],{timeout:8000})).result.result:null
if(entry?.policyPath)process.env.BOTSTACK_POLICY_PATH=entry.policyPath
if(entry?.workspace)process.env.BOTSTACK_WORKSPACE=entry.workspace
const root=entry?entry.root:join(base,'plugins',p.pluginKey,p.source.contentHash)
if(!isAbsolute(root))throw Error('No absolute plugin root')
import(pathToFileURL(join(root,'src','mcp.ts')).href)
