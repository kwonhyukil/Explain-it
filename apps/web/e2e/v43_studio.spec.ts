import { test, expect, type Page } from "@playwright/test";
import path from "node:path";
import type { LocalEvaluationContract } from "../src/types";

const question = "계좌 이체에서 원자성과 격리성은 각각 어떤 역할을 하나요?";
const transfer = "좌석 예약 두 건이 동시에 같은 좌석을 선택했습니다. ACID의 어떤 원리를 적용해야 할까요?";
const wrong = "이체는 전부 성공하거나 취소됩니다. 원자성이 동시 작업의 간섭도 막습니다.";
const fixed = "원자성은 이체 전체를 확정하거나 취소하고, 격리성은 동시 작업의 간섭을 제한합니다.";
const keys = ["원자성","격리성","간섭이 생기는 조건"];
async function fixture(page: Page, forceHold = false) {
  let count = 0;
  const contracts = new Map<string, Partial<LocalEvaluationContract>>();
  page.on("dialog", d => d.accept());
  await page.route("**/api/v1/**",async route => {
    const url = new URL(route.request().url()).pathname;
    const payload = route.request().postDataJSON() ?? {};
    const send = (json:unknown) => route.fulfill({json});
    if (url.endsWith("/index")) return send({status:{index_status:"READY"},chunk_ids:[]});
    if (url.endsWith("/blueprint")) return send({blueprint:{
      documentId:payload.document_id,documentTitle:"데이터베이스 · 트랜잭션과 ACID",
      inferredSubjectName:"데이터베이스",summaryOneLine:"트랜잭션의 성질을 상황에 맞게 설명합니다.",
      totalPages:1,totalChunkCount:1,includedChunkCount:1,samplingStrategy:"full_document",
      modelName:"gemini-3.5-flash-lite",concepts:[{order:1,title:"ACID",learningGoal:"원자성과 격리성의 차이를 설명하기",
        explainQuestion:question,sourcePages:[1],anchorChunkIds:[]}]
    }});
    if (url.endsWith("/prepare-concept")) {
      const contract = {contractId:"fixture-"+payload.phase,version:1,conceptId:payload.concept_id,
        subjectId:payload.subject_id,questionId:"q-"+payload.phase,questionText:payload.phase==="TRANSFER"?transfer:question,
        phase:payload.phase,rubricId:"r-"+payload.phase,rubricVersion:"v1",rubricScope:payload.rubric_scope,
        criteria:[],transferQuestion:transfer,documentVersions:[{documentId:payload.document_ids[0],version:1,contentHash:"fixture"}]};
      contracts.set(contract.contractId,contract);
      return send({autoConfirmed:true,contract,groundingReport:{passed:true,items:[],failureReasons:[]}});
    }
    if (url.endsWith("/contracts")) return send({contracts:[...contracts.values()]});
    if (!url.endsWith("/evaluate")) return send({events:[], documents:[]});
    const contract = contracts.get(payload.contract_id);
    expect(contract).toBeTruthy();
    expect(payload.ai_engine).toBe("gemini");
    count++;
    const first = count === 1;
    const labels = contract!.phase === "TRANSFER" ? ["동시 예약 제어"] : keys;
    return send({...contract,contractVersion:1,contractSource:"auto_verified_from_pdf",
      approvedSources:[{id:"E",page:"1쪽",text:"합성 검증 자료 · 동시에 진행되는 작업의 간섭을 확인한다."}],
      rubricItems:labels.map((keyword,i)=>({id:String(i),keyword,weight:labels.length===1?100:[30,40,30][i],
        required:true,evidenceIds:["E"],groundingKind:"verbatim_quote"})),
      holdForcedReason:forceHold?"fixture":null,
      candidate:{rubricResults:labels.map((keyword,i)=>({rubricId:String(i),
        status:first && i===1?"MISCONCEPTION":first && i===2?"MISSING":"MATCHED",evidenceId:"E",
        studentQuote:first ? ["전부 성공하거나 취소됩니다","원자성이 동시 작업의 간섭도 막습니다","이체"][i] : "없는 문장",
        detail:first && i===1?"격리성이 맡는 동시 작업 간섭 방지를 원자성의 역할로 설명했습니다.":first && i===2?"간섭이 생기는 조건을 구체적으로 제시하지 않았습니다.":keyword+"의 핵심 조건을 설명했습니다."})),
        hasUnsupportedClaim:forceHold,evidenceConflict:false,hintForNextStep:""}});
  });
  return () => count;
}

test("v4.3 합성 후보 · 세 단계 학습, 인용, 힌트, 응용과 집계", async ({page},info)=>{
  test.setTimeout(90_000);
  page.setDefaultTimeout(12_000);
  const mobile = info.project.name.includes("mobile");
  const capture = process.env.EXPLAIN_IT_CAPTURE === "1";
  const shot = async (name:string,fullPage=false) => {
    if (!capture) return;
    await page.waitForTimeout(350);
    await page.screenshot({path:path.resolve("../../docs/v44-ux-first/screens",name+(mobile?"-mobile":"-desktop")+".png"),fullPage:fullPage && (!mobile || name.includes("growth")),animations:"disabled"});
  };
  const btn=(name:RegExp)=>page.getByRole("button",{name}).first();
  const size=mobile?{width:390,height:844}:{width:1920,height:1080};
  await page.setViewportSize(size);
  const count=await fixture(page);
  await page.goto("/");
  await expect(page.locator(".studio-hero")).toBeVisible();
  await shot("01-home");
  await page.goto("/materials");
  await expect(page.locator(".v4-material-card.library")).toHaveCount(0);
  await expect(page.locator(".v4-dropzone")).toBeVisible();
  await shot("16-empty",true);
  await page.goto("/");
  await btn(mobile ? /^새 학습 시작$/ : /^새로운 학습 시작$/).click();
  await expect(page).toHaveURL(/\/learn$/);
  await shot("02-setup",true);
  await page.locator(".v4-sample-btn").last().click();
  await btn(/선택한 개념 학습 시작/).waitFor();
  if (mobile) await btn(/선택한 개념 학습 시작/).scrollIntoViewIfNeeded();
  await shot("03-fixture-roadmap",!mobile);
  await btn(/선택한 개념 학습 시작/).click();
  const editor=page.getByLabel("내 말로 설명하기");
  await expect(editor).toBeVisible();
  await expect(btn(/힌트 보기/)).toHaveCount(0);
  await expect(page.locator(".fs43-gap")).toHaveCount(0);
  const prompt = page.locator(".fs43-current");
  await expect(page.locator(".fs43-side")).toHaveCount(0);
  await expect(prompt).toBeInViewport({ratio:0.98});
  const gap = await page.evaluate(()=>Math.round(document.querySelector(".fs43-writing")!.getBoundingClientRect().top - document.querySelector(".fs43-current")!.getBoundingClientRect().bottom));
  console.log("prompt-gap",info.project.name,gap);
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThan(70);
  await shot("04-fixture-explain");
  await btn(/^참고 자료$/).click();
  if (mobile) await page.keyboard.press("Escape");
  else {
    await expect(page.locator(".fs43-side")).toBeVisible();
    await btn(/^참고 자료$/).click();
  }
  await editor.fill(wrong);
  await btn(/설명 제출하기/).click();
  await expect(page.locator(".fs43-gap")).toHaveCount(2);
  await expect(page.locator(".fs43-me mark")).toHaveCount(2);
  await expect(page.locator(".fs43-gap").first()).toContainText("격리성이 맡는");
  await shot("05-fixture-diagnosis");
  await btn(/상세 진단 보기/).click();
  const dialog=page.getByRole("dialog");
  await expect(dialog).toContainText("중간 학습 리포트");
  await expect(dialog.locator("mark")).toHaveCount(2);
  await expect(dialog.locator("footer button").last()).toBeInViewport({ratio:0.98});
  await shot("06-fixture-report");
  await dialog.getByText("참고한 원문과 근거 보기", {exact:true}).last().focus();
  await page.keyboard.press("Enter");
  await expect(dialog.locator("details[open]").last()).toBeVisible();
  await expect(dialog.locator("footer button").last()).toBeInViewport({ratio:0.98});
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(btn(/상세 진단 보기/)).toBeFocused();
  await btn(/다시 설명하기/).click();
  await btn(/힌트 보기/).click();
  await expect(dialog).toContainText("1단계");
  await expect(dialog).not.toContainText("2단계");
  await btn(/다음 힌트 보기/).click();
  await expect(dialog).toContainText("2단계");
  await btn(/다음 힌트 보기/).click();
  await expect(dialog).toContainText("3단계");
  await expect(dialog.locator(".fs43-level")).toContainText("0개 남음");
  await expect(btn(/닫고 설명 계속하기/)).toBeInViewport({ratio:0.98});
  await shot("07-fixture-hints");
  await btn(/닫고 설명 계속하기/).click();
  await editor.fill(fixed);
  await shot("08-fixture-revise");
  await btn(/설명 제출하기/).click();
  await btn(/응용 확인하기/).click();
  await expect(page.locator(".fs43-current")).toContainText(transfer);
  await expect(page.locator(".fs43-previous")).not.toHaveAttribute("open","");
  await expect(btn(/힌트 보기/)).toHaveCount(0);
  await expect(page.locator(".fs43-me")).toHaveCount(0);
  await page.evaluate(()=>{document.documentElement.dataset.textScale="large";});
  for (const width of [360,390,768,1024,1440,1536,1920]) {
    await page.setViewportSize({width,height:width===1920?1080:800});
    await expect(page.locator(".fs43-current h2")).toBeInViewport({ratio:0.98});
    await expect(editor).toBeInViewport({ratio:0.98});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  }
  await page.evaluate(()=>{document.documentElement.dataset.textScale="normal";});
  await page.setViewportSize(size);
  await editor.fill("동시 요청이 같은 좌석을 중복으로 확정하지 않도록 격리성을 적용합니다.");
  await shot("09-fixture-transfer");
  await btn(/설명 제출하기/).click();
  await btn(/결과 확인하기/).click();
  await expect(page.locator(".growth43")).toContainText("응용 통과");
  await expect(page.locator(".growth43 mark")).toHaveCount(2);
  await expect(page.locator(".r43-comparison")).toBeVisible();
  if (!mobile) await expect(page.locator(".r43-follow .r43-stage blockquote")).toBeInViewport({ratio:0.98});
  await shot("10-fixture-growth",true);
  await page.reload();
  await expect(page.locator(".growth43")).toContainText(fixed);
  expect(count()).toBe(3);
  for (const [url,name] of [["/materials","11-fixture-materials"],["/history","12-fixture-history"],["/instructor","13-fixture-instructor"],["/","14-fixture-return"]]) {
    await page.goto(url);
    await page.locator("h1").first().waitFor();
    if (url==="/materials") await expect(page.locator(".v4-material-card.library")).toHaveCount(1);
    if (url==="/history") {
      await page.locator(".studio-filter summary").click();
      await expect(page.getByRole("tablist",{name:"출처별 필터"})).toBeVisible();
      await page.locator(".studio-filter summary").click();
    }
    if (url==="/instructor") {
      await expect(page.locator(".r43-metrics")).toContainText("100%");
      await expect(page.getByText("교정 완료",{exact:true}).locator("..")).toContainText("1개");
    }
    await shot(name,true);
  }
  await page.goto("/learn");
  await page.locator(".v4-sample-btn").first().click();
  await expect(page).toHaveURL(/\/materials\/.+/);
  await page.goto("/materials");
  await expect(page.locator(".v4-material-card.library")).toHaveCount(2);
  await shot("17-fixture-multiple",true);
});

test("v4.3 강제 보류와 오개념이 겹쳐도 다음 단계 차단",async({page})=>{
  await fixture(page,true);
  await page.goto("/learn");
  await page.locator(".v4-sample-btn").last().click();
  await page.getByRole("button",{name:/선택한 개념 학습 시작/}).click();
  await page.getByLabel("내 말로 설명하기").fill(wrong);
  await page.getByRole("button",{name:"설명 제출하기"}).click();
  await expect(page.locator(".fs43-phase")).toHaveText("판정 보류");
  await expect(page.locator(".fs43-gap")).toHaveCount(0);
  await expect(page.getByRole("button",{name:/다시 설명하기|응용 확인하기|힌트 보기/})).toHaveCount(0);
});

test("v4.3 ACID 체험 · 힌트 사용부터 기록과 교수자 예시까지 외부 호출 없이 완료",async({page},info)=>{
  test.setTimeout(90_000);
  const requests:string[]=[];
  page.on("request",request=>{
    const url=new URL(request.url());
    if (url.pathname.startsWith("/api/") || (url.protocol.startsWith("http") && url.hostname!=="127.0.0.1")) requests.push(url.pathname);
  });
  const button=(name:RegExp)=>page.getByRole("button",{name}).first();
  const click=async(name:RegExp)=>button(name).click();
  await page.goto("/demo");
  const stamps:number[]=[];
  const start=Date.now();
  await click(/B\. 비상용 Mock/);
  const sample=/예시 답변 자동 입력/;
  await button(sample).waitFor();
  stamps.push(Date.now()-start);
  for(const i of [0,1,2]){
    if(i===1){
      await click(/힌트 보기/);
      await expect(page.getByRole("dialog")).toContainText("1단계");
      await click(/닫고 설명 계속하기/);
    }else await expect(button(/힌트 보기/)).toHaveCount(0);
    await click(sample);
    await click(/설명 제출하기/);
    await page.locator(".v36-submit-footer button").last().click();
    if(i<2)await button(sample).waitFor();
    else await expect(page.locator(".v36-result-hero")).toContainText("체험");
    stamps.push(Date.now()-start);
  }
  await expect(page.locator(".growth43")).toContainText("TRANSFER");
  await click(/학습 기록 보기/);
  await expect(page).toHaveURL(/\/history$/);
  await click(/^설정$/);
  await page.getByRole("link",{name:"교수자 분석 열기"}).click();
  await expect(page.getByText("아직 실제 평가 기록이 없어요.")).toBeVisible();
  expect(requests).toEqual([]);
  console.log("v43-ACID",info.project.name, "cumulative-ms", [...stamps,Date.now()-start].join(","));
});
