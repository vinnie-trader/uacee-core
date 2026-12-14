const get=id=>document.getElementById(id);
const file=get('file'), check=get('check'), save=get('save');
const fields=get('fields'), links=get('links');
let profile, revision=0, checkId=0, validated;
function message(s){get('status').textContent=s}
function invalidate(){
  revision++; validated=undefined; save.disabled=true;
  get('validation').textContent=''; get('preflight').textContent='';
  get('summary').textContent='Results'; links.textContent='';
}
const groups={model:['id','revision','quantization','context_window_tokens'],runtime:['name','version','endpoint_ref'],machine:['label','os','cpu','ram_gb','gpu']};
function render(){
  fields.textContent='';
  for(const side of ['from','to']){
    if(!profile?.[side] || typeof profile[side]!=='object')continue;
    const box=document.createElement('fieldset'), legend=document.createElement('legend');
    legend.textContent=side.toUpperCase(); box.append(legend); fields.append(box);
    for(const [group,keys] of Object.entries(groups))for(const key of keys){
      const record=profile[side][group];
      if(!record || typeof record!=='object' || !Object.prototype.hasOwnProperty.call(record,key))continue;
      const label=document.createElement('label'), input=document.createElement('input');
      input.id='/'+[side,group,key].join('/');label.htmlFor=input.id;
      label.textContent=[side.toUpperCase(),group,key].join(' ');
      const numeric=key==='ram_gb'||key==='context_window_tokens';
      input.type=numeric?'number':'text'; input.value=record[key]??'';
      input.oninput=()=>{invalidate();record[key]=numeric && input.value!==''?input.valueAsNumber:input.value;message('Edited. Check required.')};
      box.append(label,input);
    }
  }
}
file.onchange=async()=>{
  const f=file.files[0];file.value='';
  invalidate(); const r=revision; profile=undefined; fields.textContent=''; check.disabled=true;
  try{
    if(!f || f.size>65536)throw Error('Choose a JSON profile of at most 65,536 bytes.');
    const p=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer()));
    if(revision!==r)return;
    if(p?.schema_version!=='1.0-draft') throw Error('Expected schema_version 1.0-draft.');
    profile=p;render();check.disabled=false;message('Imported. Unchecked.');
  }catch(e){if(revision===r){message('Import failed: '+e.message);get('summary').textContent='Import error';get('summary').focus()}}
};
function navigation(items){
  links.textContent='';
  for(const item of items){
    const path=item.path, target=get(path);
    if(path!=='//to'&&!target)continue;
    const btn=document.createElement('button');btn.textContent=path==='//to'?'Load complete profile':'Go to '+path;
    btn.onclick=()=>path==='//to'?file.click():target.focus();links.append(btn);
  }
}
async function request(stage,body){
  const response=await fetch('/'+stage,{method:'POST',headers:{'Content-Type':'application/json'},body,redirect:'error'});
  if(!response.ok)throw Error('HTTP '+response.status);
  const result=await response.json();
  const good=stage==='validate'?typeof result?.valid==='boolean'&&Array.isArray(result.issues):['BLOCKED','WARNING','READY'].includes(result?.status)&&Array.isArray(result.findings);
  if(!good)throw Error('Unexpected response');
  return result;
}
check.onclick=async()=>{
  const id=++checkId,r=revision, current=()=>id===checkId && r===revision;
  const body=JSON.stringify(profile);validated=undefined;save.disabled=true;links.textContent='';
  get('validation').textContent='';get('preflight').textContent='';get('summary').textContent='Results';
  let stage='validate';message('Validating…');
  try{
    const v=await request(stage,body); if(!current())return;
    get('validation').textContent=JSON.stringify(v,null,2);
    if(!v.valid){navigation(v.issues);get('summary').textContent='Validation errors';message('Schema invalid.');return}
    validated=body;save.disabled=false;stage='preflight';message('Schema valid. Checking preflight…');
    const p=await request(stage,body);if(!current())return;
    get('preflight').textContent=JSON.stringify(p,null,2);navigation(p.findings);
    get('summary').textContent='Preflight '+p.status; message('Schema valid. Preflight '+p.status+'.');
  }catch(e){if(current()){get('summary').textContent=stage+' unavailable';message(stage+' transport or response error: '+e.message)}}
  finally{if(current() && document.activeElement===check)get('summary').focus()}
};
save.onclick=()=>{
  if(validated===undefined)return;
  const url=URL.createObjectURL(new Blob([validated],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='checked-profile.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};

const savedFile = get('saved-pair-file');
const savedResult = get('saved-result');
const savedStatus = get('saved-status');
let savedSelection = 0;

function armLines(label, arm) {
  const actual = arm.actual === null ? 'No answer (ungraded)' : JSON.stringify(arm.actual);
  return [
    label + ' · ' + arm.runId,
    'Actual: ' + actual,
    'Saved verdict: ' + arm.verdict,
    'Reason: ' + [arm.reason, arm.executionCode].filter(Boolean).join(' / '),
  ];
}

savedFile.onchange = async () => {
  const selection = ++savedSelection;
  const file = savedFile.files[0];
  savedFile.value = '';
  savedResult.textContent = '';
  savedStatus.textContent = '';
  if (!file) return;
  if (file.size > 65536) {
    savedStatus.textContent = 'File exceeds the 64 KiB limit.';
    return;
  }
  savedStatus.textContent = 'Verifying saved evidence…';
  try {
    const response = await fetch('/saved-pair', {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body: file, redirect: 'error',
    });
    if (!response.ok) throw Error('Verification failed');
    const pair = await response.json();
    if (selection !== savedSelection) return;
    savedResult.textContent = [
      'Pair: ' + pair.pairId + ' · ' + pair.status,
      'Policy: ' + pair.policy,
      'Question: ' + pair.question,
      'Expected: ' + JSON.stringify(pair.expected),
      '', ...armLines('FROM', pair.from), '', ...armLines('TO', pair.to),
      '', 'Producer commit: ' + pair.producer, 'File SHA-256: ' + pair.fileSha256,
      'Pair digest: ' + pair.pairDigest,
    ].join('\n');
    savedStatus.textContent = 'Verified saved synthetic evidence.';
  } catch {
    if (selection === savedSelection) savedStatus.textContent = 'Could not verify this saved pair. Choose a reviewed export.';
  }
};
