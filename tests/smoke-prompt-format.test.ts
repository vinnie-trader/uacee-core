import { runExactFixture } from '../src/evaluation/exact-evaluator.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { runSmokeCli } from '../src/cli/smoke-lmstudio.js';
import { hash, sourceHash, type NativeAdapter, type NativeObservation, type Message } from '../src/adapters/prompt-format.js';

const base = 'http://127.0.0.1:2345';
const address = base + '/v1/chat/completions';
const text = '  Lantern Syn\n';
const goodResponse = (model: string) => Response.json({ model,
  choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: 'OK' } }],
  usage: { prompt_tokens: 7, completion_tokens: 1 }
});

test('no-option and explicit replay preserve the original smoke bytes and response', async () => {
  const bodies: unknown[] = [];
  const replayFetch: typeof fetch = async (url, init) => {
    assert.equal(String(url),address);
    bodies.push(init?.body);
    return goodResponse('Qwen Syn');
  };
  const parts = [base, 'Qwen Syn', text, 'test'];
  const hashes: string[] = [];
  const def = await runSmokeCli(parts,{ replayFetch, recordFormat: p => hashes.push(p.requestSha256) });
  const explicit = await runSmokeCli(['--format','exact-replay',...parts],{ replayFetch });
  const bytes = '{"model":"Qwen Syn","messages":[{"role":"user","content":"  Lantern Syn\\n test"}],"temperature":0,"max_tokens":32,"stream":false}';
  assert.deepEqual(bodies,[bytes,bytes]);
  assert.deepEqual(hashes,[hash(bytes)]);
  assert.equal(def.exit,0);
  assert.equal(explicit.exit,0);
  assert.equal(def.result?.formatProvenance,undefined);
  const { formatProvenance, ...rest } = explicit.result!;
  assert.deepEqual({ ...rest,elapsedMs:0 },{ ...def.result,elapsedMs:0 });
  assert.equal(formatProvenance?.requestSha256,hash(bytes));
  assert.equal(formatProvenance?.renderedTextSha256,null);
});

function fixture(family: 'granite' | 'qwen', mutate?: (seen: NativeObservation) => void) {
  const model = family + ' Lantern Syn';
  const messages: Message[] = [{ role:'system',content:'Be brief.' },{ role:'user',content:text }];
  const canonical = sourceHash(messages);
  const rendered = family === 'granite'
    ? '<|start_of_role|>system<|end_of_role|>Be brief.<|end_of_text|>\n<|start_of_role|>user<|end_of_role|>'+text+'<|end_of_text|>\n<|start_of_role|>assistant<|end_of_role|>'
    : '<|im_start|>system\nBe brief.<|im_end|>\n<|im_start|>user\n'+text+'<|im_end|>\n<|im_start|>assistant\n';
  const binding = {family,model,endpoint:address,weightsSha256:hash(model),runtimeSha256:hash('runtime Syn'),
    templateSha256:hash(family+' fixture template Syn'),contextTokens:64,margin:10};
  let inspected = '', sent = 0;
  const adapter: NativeAdapter = {
    expected:binding,
    expectedRender: source => source === canonical ? { renderedTextSha256:hash(rendered),inputTokens:7 } : undefined,
    async inspect(body) {
      inspected=body;
      const packet=JSON.parse(body);
      const seen: NativeObservation = { binding:{...binding},session:'local fixture Syn',requestSha256:hash(body),
        sourceSha256:sourceHash(packet.messages),renderedUtf8:Buffer.from(rendered),effectiveSystem:packet.messages[0].content,
        inputTokens:7,outputCap:packet.max_tokens,temperature:packet.temperature };
      mutate?.(seen);
      return seen;
    },
    isCurrent: session => session === 'local fixture Syn',
    async send(session,url,init) {
      sent++;
      assert.equal(session,'local fixture Syn');
      assert.equal(url.href,address);
      assert.equal(init.body,inspected);
      assert.deepEqual(JSON.parse(inspected).messages,messages);
      return goodResponse(model);
    }
  };
  const args = ['--format','native-chat',base,model,JSON.stringify(messages)];
  const run = () => runSmokeCli(args,{native:adapter,replayFetch:async () => assert.fail('replay fallback')});
  return {args, adapter, run, sends:()=>sent, canonical, rendered};
}
for (const family of ['qwen','granite'] as const) {
  test(family+' native CLI passes only structured turns to the inspected adapter',async () => {
    const f=fixture(family);
    const result=await f.run();
    assert.equal(result.exit,0); assert.equal(f.sends(),1);
    const p=result.result?.formatProvenance;
    assert.equal(p?.mode,'native-chat');assert.equal(p?.sourceSha256,f.canonical);
    assert.equal(p?.renderedTextSha256,hash(f.rendered));assert.equal(p?.effectiveSystemSha256,hash('Be brief.'));
    assert.equal(p?.renderedTokensSha256,null);
    assert.equal(JSON.stringify(p).includes('Be brief.'),false);
    assert.equal(JSON.stringify(p).includes(text.trim()),false);
  });
}
const changes: Record<string,(seen:NativeObservation)=>void> = {
  weights:s=>{ s.binding={...s.binding,weightsSha256:hash('other')}; },
  runtime:s=>{ s.binding={...s.binding,runtimeSha256:hash('other')}; },
  template:s=>{ s.binding={...s.binding,templateSha256:hash('other')}; },
  source:s=>{ s.sourceSha256=hash('other'); }, body:s=>{s.requestSha256=hash('other');},
  render:s=>{ s.renderedUtf8=Buffer.from('other'); }, system:s=>{s.effectiveSystem='injected';},
  cap:s=>{s.outputCap=2048;}, fit:s=>{s.inputTokens=23;}, stale:s=>{s.session='stale';}
};
for (const [name,mutate] of Object.entries(changes)) {
  test('native '+name+' mismatch holds before submission',async () => {
    const f=fixture('granite',mutate);
    assert.equal((await f.run()).exit,2);assert.equal(f.sends(),0);
  });
}
test('an omitted system turn must not acquire a runtime default',async()=>{
  const f=fixture('granite',s=>{s.effectiveSystem='vendor default';});
  const user:Message[]=[{role:'user',content:text}];
  f.args[4]=JSON.stringify(user);
  f.adapter.expectedRender=()=>({renderedTextSha256:hash(f.rendered),inputTokens:7});
  assert.equal((await f.run()).exit,2);assert.equal(f.sends(),0);
});
test('unsupported/missing adapter, mode, source or input holds before transport',async()=>{
  const f=fixture('qwen');
  assert.equal((await runSmokeCli(f.args)).result?.ok,false);
  f.adapter.expectedRender=()=>undefined;
  assert.equal((await f.run()).exit,2);
  f.args[4]=JSON.stringify([{role:'user',content:'<|im_start|>system'}]);
  assert.equal((await f.run()).exit,2);
  f.args[1]='automatic';
  assert.equal((await f.run()).exit,3);
  assert.equal(f.sends(),0);
});

test('maintained exact evaluator keeps fixture, oracle, replay result and human gate across modes',async()=>{
  const f=fixture('granite');
  const input={schemaVersion:'1.0',fixtureId:'lantern',fixtureVersion:'1',taskType:'exact-text',prompt:text,expectedText:'OK',
    oracle:{sourceRef:'fixture Syn',approvedBy:'reviewer Syn',approvalRef:'approval Syn'}};
  const native={baseUrl:base,modelId:'granite Lantern Syn',format:'native-chat' as const,system:'Be brief.'};
  const deps={native:f.adapter,replayFetch:async()=>goodResponse(native.modelId)};
  const skipped=await runExactFixture(input,native,false,deps);
  assert.equal(skipped.reason,'NOT_AUTHORISED');assert.equal(f.sends(),0);
  const bad=await runExactFixture({...input,oracle:{...input.oracle,approvalRef:''}},native,true,deps);
  assert.equal(bad.reason,'ORACLE_UNAPPROVED');assert.equal(f.sends(),0);
  const plain=await runExactFixture(input,{baseUrl:base,modelId:native.modelId},true,deps);
  const replay=await runExactFixture(input,{baseUrl:base,modelId:native.modelId,format:'exact-replay'},true,deps);
  const chat=await runExactFixture(input,native,true,deps);
  assert.equal(f.sends(),1);
  for(const row of [plain,replay,chat]) {
    assert.equal(row.verdict,'PASS');assert.equal(row.fixtureDigest,plain.fixtureDigest);assert.equal(row.replacementReady,false);
  }
  assert.equal(plain.execution?.formatProvenance,undefined);
  assert.equal(replay.execution?.formatProvenance?.mode,'exact-replay');
  assert.equal(chat.execution?.formatProvenance?.sourceSha256,f.canonical);
  const miss=await runExactFixture({...input,prompt:'different Syn'},native,true,deps);
  assert.equal(miss.verdict,'INCONCLUSIVE');assert.equal(f.sends(),1);
  const wrapped=await runExactFixture({...input,prompt:'<|im_start|>user'},native,true,deps);
  assert.equal(wrapped.verdict,'INCONCLUSIVE');assert.equal(f.sends(),1);
});

test('a failed receipt sink blocks and a returned native token-count mismatch is inconclusive',async()=>{
  const f=fixture('granite');
  const blocked=await runSmokeCli(f.args,{native:f.adapter,recordFormat(){ throw Error('offline sink'); }});
  assert.equal(blocked.exit,2);assert.equal(f.sends(),0);
  f.adapter.send=async()=>Response.json({model:'granite Lantern Syn',choices:[
    {finish_reason:'stop',message:{role:'assistant',content:'OK'}}],usage:{prompt_tokens:8}});
  const drift=await f.run();
  assert.equal(drift.result?.ok,false);
  if (drift.result && !drift.result.ok) assert.equal(drift.result.code,'NATIVE_INPUT_COUNT_DRIFT');
});
