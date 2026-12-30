import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {gzipSync} from 'node:zlib'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'

const root=new URL('../',import.meta.url)
const read=file=>readFileSync(new URL(file,root))
const files=[
  'LICENSE','lib/bootstrap.mjs','lib/bootstrap-sync.mjs',
  'scripts/standalone-main.mjs','scripts/bootstrap.mjs','scripts/install-dsh.mjs',
  'scripts/confirm-import.mjs','distribution/SHA256SUMS','distribution/dsh-session-hopper-0.9.1-setup.3.tgz'
]

// Embedded via node -e. Backticks avoid PowerShell 5's native argument quoting.
async function unpack(expected) {
  const fs=require(`node:fs`),path=require(`node:path`);
  const data=fs.readFileSync(process.argv[1],`utf8`).split(/\r?\n# HOPPER_PAYLOAD\r?\n/);
  const bytes=Buffer.from((data[1]||``).replace(/#|\s/g,``),`base64`);
  if(data.length!==2 || require(`node:crypto`).createHash(`sha256`).update(bytes).digest(`hex`)!==expected)
    throw Error(`Installer checksum mismatch. Download the original file again.`);
  const parts=JSON.parse(require(`node:zlib`).gunzipSync(bytes));
  const dir=fs.mkdtempSync(path.join(require(`node:os`).tmpdir(),`dsh-setup-`));
  try {
    for(const [name,content] of Object.entries(parts)){
      if(!/^(?:LICENSE|(?:scripts|lib|distribution)\/[\w-]+(?:\.[\w-]+)*)$/.test(name)) throw Error(`Bad installer path`);
      const dest=path.join(dir,name);
      fs.mkdirSync(path.dirname(dest),{mode:448,recursive:true});
      fs.writeFileSync(dest,Buffer.from(content,`base64`),{mode:384,flag:`wx`});
    }
    const entry=require(`node:url`).pathToFileURL(path.join(dir,`scripts/standalone-main.mjs`));
    const {runSetup}=await import(entry.href);
    await runSetup();
  } finally {fs.rmSync(dir,{recursive:true,force:true,maxRetries:3});}
}
function failure(error){
  const msg=String(error?.message||``);
  console.error(/^[^\r\n]{1,128}$/.test(msg)&&(/[\u4e00-\u9fff]/.test(msg)||msg.startsWith(`Installer checksum`))?msg:`Setup failed. Check disk space, npm access and DSH configuration.`);
  process.exitCode=1;
}

export function build(){
  const unix=read('scripts/standalone-unix.sh').toString().trim()
  const windows=read('scripts/standalone-windows.ps1').toString().trim()
  const parts=Object.fromEntries(files.map(file=>[file,read(file).toString('base64')]))
  const packed=gzipSync(JSON.stringify(parts),{level:9})
  const hash=createHash('sha256').update(packed).digest('hex')
  const loader=('('+unpack+')(`'+hash+'`).catch('+failure+');').replace(/\n\s*/g,' ')
  if(/["']/.test(loader)||/<#|#>/.test(unix))throw Error('Incompatible launcher quoting')
  const script=[
    '#!/bin/sh',
    'echo "\\" | Out-Null <#" >/dev/null',
    '# DSH Session Hopper. macOS / Linux: sh ./DSH-Setup.ps1',
    'set -eu','umask 077',unix,'NODE=$(hopper_node) || exit 1',
    'PATH="${NODE%/*}:$PATH" exec "$NODE" -e \''+loader+'\' "$0" "$@"',
    'exit 1','#>',
    '# DSH Session Hopper. Windows: pwsh -NoProfile -File .\\DSH-Setup.ps1',
    "$ErrorActionPreference = 'Stop'",windows,
    '$before = $env:Path','try {','    $nodeExe = Get-HopperNode',
    "    & $nodeExe -e '"+loader+"' $PSCommandPath @args",
    '    $result = $LASTEXITCODE','} finally { $env:Path = $before }','exit $result',
    '# HOPPER_PAYLOAD',...packed.toString('base64').match(/.{1,120}/g).map(row=>'# '+row),''
  ].join('\n')
  if(/[^\x09\x0a\x20-\x7e]/.test(script))throw Error('Expected LF and ASCII')
  return script
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  writeFileSync(new URL('../DSH-Setup.ps1',root),build())
}
