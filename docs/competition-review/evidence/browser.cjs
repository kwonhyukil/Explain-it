const {chromium}=require("playwright"),fs=require("fs"),path=require("path"),{spawn}=require("child_process");
const tour=process.argv.includes("--tour");
const out=path.resolve(__dirname,".."),root=path.resolve(out,"../.."),tmp=path.join(process.env.TEMP,fs.readFileSync(path.join(__dirname,"runtime.txt"),"utf8").trim()),base='http://127.0.0.1:45173',api='http://127.0.0.1:48081';
const data={health:{},layout:[],mock:[],fixture:[],errors:[]},sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function run(){
const env={...process.env,GEMINI_API_KEY:"",GEMINI_PROJECT_CONFIRMED:"false",DATABASE_URL:"",LOCAL_RAG_DB_PATH:path.join(tmp,"review.sqlite"),API_PROXY_TARGET:api,CORS_ORIGINS:base};
const server=spawn(path.join(root,"apps/api/.venv/Scripts/python.exe"),["-m","uvicorn","app.main:app","--host","127.0.0.1","--port","48081","--no-access-log"],{env,cwd:path.join(tmp,"apps/api"),windowsHide:true,stdio:"ignore"});
const web=spawn(process.execPath,[path.join(root,"node_modules/vite/bin/vite.js"),"preview","--host","127.0.0.1","--port","45173","--strictPort"],{env,cwd:path.join(tmp,"apps/web"),windowsHide:true,stdio:"ignore"});
let browser;
try{
for(let i=0;i<100;i++){try{if((await fetch(base)).ok && (await fetch(api+"/health/live")).ok)break}catch{}await sleep(200)}
for(const key of ["live","ready"])data.health[key]=(await fetch(api+"/health/"+key)).status;
browser=await chromium.launch();data.chromium=browser.version();
let p,observed=[],clicks=0,nav=0,clock=0;
async function open(){if(p)await p.close();p=await browser.newPage({viewport:{width:1920,height:1080}});p.setDefaultTimeout(6500);observed=[];p.on("dialog",d=>d.accept());p.on("pageerror",e=>data.errors.push(e.name));p.on("framenavigated",f=>{if(f===p.mainFrame())nav++});await p.route("**/*",r=>{const url=new URL(r.request().url());if(url.protocol==="http:"&&url.origin===base){if(url.pathname.startsWith("/api"))observed.push(url.pathname);return r.continue()}return r.abort()})}
const btn=re=>p.getByRole("button",{name:re}).first(),click=async l=>{await l.click();clicks++},go=async route=>{await p.goto(base+route);await p.locator("h1").first().waitFor();await sleep(350)},measure=async name=>{
data.layout.push(await p.evaluate(name=>{let rect=e=>e?.getBoundingClientRect();const a=rect(document.querySelector(".v42-conversation-head")),b=rect(document.querySelector(".v42-timeline")),c=rect(document.querySelector(".v42-composer"));return {name,w:innerWidth,h:innerHeight,overflow:document.documentElement.scrollWidth-innerWidth,clippedButtons:[...document.querySelectorAll("button")].filter(e=>e.offsetWidth&&e.scrollWidth>e.clientWidth+2).length,composerFits:c?c.bottom<=innerHeight+1&&b.bottom<=c.top+1&&a.bottom<=b.top+1:null,font:[...document.querySelectorAll("h1,p,button,small,textarea")].filter(e=>e.offsetWidth).reduce((a,e)=>{const k=e.tagName,s=parseFloat(getComputedStyle(e).fontSize);a[k]=Math.min(a[k]||100,s);return a},{})}},name))},
snap=async(name,fullPage=false)=>{if(tour)return;await sleep(350);await measure(name);await p.screenshot({path:path.join(out,"screenshots",name+".png"),fullPage,animations:"disabled"})},
stats=()=>p.evaluate(()=>JSON.parse(localStorage.getItem("explain-it-demo-v1")||"{}").sessions?.at(-1)?.attempts.map(a=>({phase:a.phase,source:a.evaluationSource,hints:a.hintCount,contract:a.contractId,passed:a.evaluation?.passed,score:a.evaluation?.totalScore,len:a.answer?.length}))),
mark=stage=>{let now=Date.now();data.mock.push({stage,ms:now-clock,clicks,nav});clock=now;clicks=nav=0};
async function task(label,cb){try{await cb()}catch(e){data.errors.push([label,e.message.split("\n")[0]]);console.log(label,e.message.slice(0,240));if(p&&!p.isClosed())console.log((await p.locator("button").allTextContents()).slice(-10))}}
await task("mock",async()=>{
await open();await go("/demo");clicks=nav=0;clock=Date.now();await click(btn(/B\. 비상용 Mock/));const example=()=>btn(/예시 답변 자동 입력/);await example().waitFor();mark("start");
for(let i=0;i<3;i++){
if(i===1){for(let n=0;n<3;n++){await click(btn(/힌트 보기/));await p.locator(".inline-hints-list .shown").nth(n).waitFor()}mark("hints")}
await click(example());await click(btn(/설명 제출하기/));const next=p.locator(".v36-submit-footer").getByRole("button").last();await example().waitFor({state:"hidden"});await next.waitFor();mark(["first","revision","transfer"][i]);await click(next);if(i<2)await example().waitFor();else await p.locator(".v36-result-hero").waitFor();mark(["revise-open","transfer-open","result"][i])}
if(tour){
await click(btn(/학습 기록 보기/));await p.waitForURL("**/history");mark("history");
await click(btn(/^설정$/));await p.waitForURL("**/settings");mark("settings");
await click(p.locator('a[href="/instructor"]:visible').first());await p.getByText("아직 실제 평가 기록이 없어요.").waitFor();mark("instructor");data.mockRequests=observed;return}
data.mockRequests=[...observed];data.mockSaved=await stats();await snap("11-mock-result",true);await p.reload();await p.locator(".v36-result-hero").waitFor();data.mockReload=await stats();await go("/history");await snap("12-history");await go("/settings");await snap("13-settings");await go("/instructor");await snap("14-instructor",true)
});
if(process.argv.includes("--timing"))return;
if(!tour){await task("home",async()=>{await open();await go("/");await snap("01-home");await p.setViewportSize({width:360,height:800});await snap("02-mobile");await p.setViewportSize({width:1920,height:1080});await p.locator(".v4-sample-btn").last().click();await sleep(3000);await snap("03-disabled");data.disabledPaths=observed});
for(const [name,content] of [["empty",""],["broken","%PDF-1.4\nnot a PDF\n%%EOF"]])await task(name,async()=>{
await open();await go("/");await p.locator('input[type=file]').first().setInputFiles({name:name+".pdf",mimeType:"application/pdf",buffer:Buffer.from(content)});await sleep(1700);await snap(name);data[name]={requests:observed,alert:await p.getByRole("alert").allTextContents()}})

}await task("fixture",async()=>{
await open();if(tour)await p.setViewportSize({width:360,height:800});let contract,count=0,question="트랜잭션의 원자성을 자신의 말로 설명해 주세요.",title="원자성",transferQuestion="송금 중 입금에 실패했다면 출금 내역은 어떻게 처리해야 할까요?";
await p.route("**/api/v1/**",async r=>{
const url=new URL(r.request().url()).pathname,x=r.request().postDataJSON()||{},send=json=>r.fulfill({json});data.fixture.push(url.split("/").pop());
if(url.endsWith("/index")){data.indexLengths=Object.fromEntries(Object.entries(x).map(([k,v])=>[k,JSON.stringify(v).length]));await sleep(1600);return send({status:{index_status:"READY"},chunk_ids:[]})}
if(url.endsWith("/blueprint"))return send({blueprint:{documentId:x.document_id,documentTitle:"평가용 합성 자료",inferredSubjectName:"데이터베이스",summaryOneLine:"평가용 예시",totalPages:1,totalChunkCount:1,includedChunkCount:1,samplingStrategy:"full_document",modelName:"gemini-3.5-flash-lite",concepts:[{order:1,title,learningGoal:title,explainQuestion:question,sourcePages:[1],anchorChunkIds:[]}]}});
if(url.endsWith("/prepare-concept")){
const groundingReport={passed:true,items:[],failureReasons:[]};
contract={contractId:"fixture-"+x.phase,version:1,conceptId:x.concept_id,subjectId:x.subject_id,questionId:"Q-"+x.phase,questionText:x.phase==="TRANSFER"?transferQuestion:question,phase:x.phase,rubricScope:x.rubric_scope,rubricId:"fixture",rubricVersion:"v1",criteria:[],groundingReport,transferQuestion,documentVersions:[{documentId:x.document_ids[0],version:1,contentHash:"synthetic"}]};
return send({autoConfirmed:true,contract,groundingReport})}
if(url.endsWith("/contracts"))return send({contracts:contract?[contract]:[]});
if(url.endsWith("/local/evaluate")){
count++;
if(count===1)return r.fulfill({status:429,json:{detail:{code:"GEMINI_RATE_LIMIT",message:"Fixture"}}});
return send({...contract,contractVersion:1,contractSource:"auto_verified_from_pdf",approvedSources:[{id:"E",page:"1쪽",text:"평가용 합성 근거"}],rubricItems:[{id:"A",keyword:count===4?"송금 복구":"부분 반영 금지",required:true,weight:100,evidenceIds:["E"],groundingKind:"verbatim_quote"}],candidate:{rubricResults:[{rubricId:"A",status:count===2||(tour&&count===4)?"MISCONCEPTION":"MATCHED",detail:"평가용 합성 판정",evidenceId:"E"}],hasUnsupportedClaim:false,evidenceConflict:false,hintForNextStep:"예시"}})}
return send({events:[],documents:[]})
});
await go("/");await p.locator(".v4-sample-btn").last().click();await sleep(480);await snap("04-fixture-progress");await btn(/바로 설명 시작/).waitFor();await snap("05-fixture-roadmap");await btn(/바로 설명 시작/).click();
const editor=p.locator("#v42-explanation"),submit=()=>btn(/설명 제출하기/).click();
await editor.fill("전체 중에서 성공한 작업만 확정할 수 있다고 생각합니다.");await snap("06-fixture-first");await submit();await p.getByRole("alert").first().waitFor();await snap("07-fixture-limit");await btn(/다시 시도/).click();await btn(/다시 설명하기/).waitFor();await snap("08-fixture-feedback");await btn(/다시 설명하기/).click();
for(let i=0;i<3;i++)await btn(new RegExp("힌트 보기.*"+i+"/3")).click();
await editor.fill("작업은 함께 확정하고 한 단계라도 실패하면 모두 되돌립니다.");await snap("09-fixture-revise");await submit();await btn(/응용 확인하기/).click();await editor.fill("입금이 실패했으므로 해당 출금도 되돌려야 합니다.");await snap("10-fixture-transfer");
data.transferHistory=await p.locator(".v42-timeline").evaluate(e=>({prior:e.innerText.includes("전체 중에서"),evidence:e.querySelectorAll("details").length,hints:e.innerText.includes("힌트 보기")}));
if(tour){await sleep(500);await measure("mobile-start");await p.screenshot({path:path.join(out,"screenshots","18-fixture-native360.png")});await submit();await sleep(900);data.retry=await stats();await p.screenshot({path:path.join(out,"screenshots","19-fixture-fail.png")});return}
for(const w of [360,390,768,1024,1440,1920]){await p.setViewportSize({width:w,height:w<500?800:w===1920?1080:900});await sleep(200);await measure("transfer");if(w===360)await snap("15-fixture-mobile")}
await submit();await btn(/결과 확인하기/).click();await p.locator(".v36-result-hero").waitFor();await snap("16-fixture-result",true);data.saved=await stats();await p.reload();await sleep(750);data.reload=await stats();await go("/instructor");await snap("17-fixture-instructor",true)
});
}finally{fs.writeFileSync(path.join(__dirname,process.argv.includes("--timing")?"timing.json":tour?"tour.json":"browser.json"),JSON.stringify(data,null,2));await browser?.close();server.kill();web.kill()}
}run().catch(e=>{console.error(e.message);process.exitCode=1})