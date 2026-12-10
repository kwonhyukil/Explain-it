import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, "../public/samples");

const BASE_CSS = `
  @page { size: A4; margin: 18mm 16mm 18mm 16mm; }
  body {
    font-family: "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif;
    color: #1e293b;
    font-size: 11.2pt;
    line-height: 1.65;
    margin: 0;
  }
  .page { page-break-after: always; }
  .page:last-child { page-break-after: auto; }
  .banner {
    font-size: 9pt;
    color: #475569;
    border-bottom: 1px solid #cbd5e1;
    padding-bottom: 6px;
    margin-bottom: 14px;
    display: flex;
    justify-content: space-between;
  }
  h1 { font-size: 18pt; color: #312e81; margin: 0 0 8px; }
  h2 { font-size: 13.5pt; color: #1e3a8a; margin: 16px 0 8px; border-left: 4px solid #6757d9; padding-left: 10px; }
  h3 { font-size: 11.5pt; color: #334155; margin: 12px 0 4px; }
  p { margin: 6px 0 10px; }
  ul { margin: 6px 0 12px; padding-left: 20px; }
  li { margin-bottom: 5px; }
  .callout {
    background: #f8fafc;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    padding: 10px 12px;
    margin: 10px 0;
  }
  .footer {
    margin-top: 22px;
    padding-top: 8px;
    border-top: 1px dashed #cbd5e1;
    font-size: 8.5pt;
    color: #64748b;
  }
`;

const OS_DEADLOCK_HTML = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>${BASE_CSS}</style></head><body>
<section class="page">
  <div class="banner">
    <span>운영체제 핵심 강의노트 · 체험용 제작 자료</span>
    <span>Explain-It Sample PDF · 1/3</span>
  </div>
  <h1>운영체제: 교착 상태(Deadlock)의 원인과 해결</h1>
  <p>본 문서는 Explain-It 역설명 학습 체험을 위해 제작된 학습용 강의노트입니다. 프로세스 동기화와 자원 할당 과정에서 발생하는 교착 상태의 원리, 4가지 필요조건, 예방·회피·탐지 기법을 정리합니다.</p>

  <h2>1. 교착 상태(Deadlock)의 정의와 발생 배경</h2>
  <p>교착 상태(Deadlock)란 둘 이상의 프로세스가 서로 상대방이 점유하고 있는 자원이 해제되기를 무한정 기다리면서, 어느 프로세스도 더 이상 진행할 수 없는 상태를 말합니다. 일시적으로 CPU 할당이 지연되는 기아(Starvation)와 달리, 교착 상태에서는 외부 개입 없이는 대기 상태가 영구적으로 해소되지 않습니다.</p>

  <h2>2. 교착 상태의 4가지 필요조건 (Coffman Conditions)</h2>
  <p>교착 상태가 발생하려면 아래 네 가지 조건이 <strong>모두 동시에</strong> 성립해야 합니다. 네 조건 중 단 하나라도 성립하지 않으면 교착 상태는 발생하지 않습니다.</p>
  <ul>
    <li><strong>상호 배제(Mutual Exclusion)</strong>: 자원은 한 번에 하나의 프로세스만 배타적으로 사용할 수 있어야 합니다. 읽기 전용 파일처럼 공유 가능한 자원은 상호 배제 대상이 아닙니다.</li>
    <li><strong>점유와 대기(Hold and Wait)</strong>: 프로세스가 이미 최소 하나 이상의 자원을 점유한 상태에서, 다른 프로세스가 점유 중인 추가 자원을 얻기 위해 대기해야 합니다.</li>
    <li><strong>비선점(No Preemption)</strong>: 이미 할당된 자원은 해당 프로세스가 작업을 마치고 스스로 반납하기 전까지 다른 프로세스가 강제로 빼앗을 수 없어야 합니다.</li>
    <li><strong>순환 대기(Circular Wait)</strong>: 대기 중인 프로세스 집합 {P0, P1, ..., Pn}에서 P0는 P1이 가진 자원을, P1은 P2가 가진 자원을, Pn은 P0가 가진 자원을 기다리는 닫힌 순환 고리가 형성되어야 합니다.</li>
  </ul>
  <div class="callout">
    <strong>주의할 오개념:</strong> 네 조건은 교착 상태의 "필요조건"이며, 특히 단일 인스턴스 자원 할당 그래프에서는 사이클(순환 대기)이 곧 교착 상태를 의미하지만, 동일 자원이 여러 인스턴스 존재하는 경우에는 사이클이 있어도 다른 프로세스가 자원을 반납하면 교착 상태가 아닐 수 있습니다.
  </div>
  <div class="footer">Explain-It 체험용 제작 자료 (실제 대학 배포 자료 아님)</div>
</section>

<section class="page">
  <div class="banner">
    <span>운영체제 핵심 강의노트 · 체험용 제작 자료</span>
    <span>Explain-It Sample PDF · 2/3</span>
  </div>
  <h2>3. 교착 상태 예방(Prevention)과 회피(Avoidance)</h2>
  <p>운영체제는 교착 상태를 처리하기 위해 크게 예방(Prevention), 회피(Avoidance), 탐지 및 회복(Detection and Recovery), 무시(Ostrich Algorithm) 네 가지 전략을 선택할 수 있습니다.</p>

  <h3>3.1 예방(Prevention): 4가지 필요조건 중 최소 하나를 원천 차단</h3>
  <ul>
    <li><strong>점유와 대기 제거</strong>: 프로세스가 실행 시작 전에 필요한 모든 자원을 한꺼번에 요청·할당받거나, 새 자원을 요청하기 전에 현재 점유 중인 자원을 모두 반납하도록 강제합니다. 자원 이용률이 낮아지고 기아가 발생할 수 있습니다.</li>
    <li><strong>비선점 제거</strong>: 추가 자원을 즉시 할당받지 못하면 이미 점유한 자원을 암묵적으로 반납하게 합니다. CPU 레지스터나 메모리처럼 상태 저장·복원이 쉬운 자원에만 제한적으로 적용할 수 있습니다.</li>
    <li><strong>순환 대기 제거</strong>: 모든 자원 유형에 전역적 번호(순서)를 부여하고, 프로세스가 반드시 번호가 증가하는 오름차순으로만 자원을 요청하도록 강제합니다. 실무에서 락 순서 규약(Lock Ordering)으로 널리 쓰입니다.</li>
  </ul>

  <h3>3.2 회피(Avoidance): 안전 상태(Safe State) 유지와 은행원 알고리즘</h3>
  <p>회피 기법은 프로세스별 최대 자원 요구량(Max) 같은 사전 정보를 바탕으로, 자원 할당 요청이 들어올 때마다 할당 후 시스템이 <strong>안전 상태(Safe State)</strong>에 머무는지 검사합니다. 안전 상태란 모든 프로세스가 교착 상태 없이 종료할 수 있는 안전 순서열(Safe Sequence)이 최소 하나 이상 존재하는 상태입니다.</p>
  <p>다익스트라의 <strong>은행원 알고리즘(Banker's Algorithm)</strong>은 현재 가용 자원(Available), 할당량(Allocation), 추가 필요량(Need = Max - Allocation)을 시뮬레이션하여 요청 승인 후에도 안전 순서열이 존재할 때만 자원을 할당하고, 불안전 상태(Unsafe State)가 되면 요청을 대기시킵니다.</p>
  <div class="callout">
    <strong>주의할 오개념:</strong> 불안전 상태(Unsafe State)는 곧바로 교착 상태를 뜻하지는 않습니다. 불안전 상태는 교착 상태로 진입할 가능성이 열린 상태이며, 실제 프로세스들이 최대 요구량보다 적게 요청하고 종료하면 교착 상태 없이 끝날 수도 있습니다.
  </div>
  <div class="footer">Explain-It 체험용 제작 자료 (실제 대학 배포 자료 아님)</div>
</section>

<section class="page">
  <div class="banner">
    <span>운영체제 핵심 강의노트 · 체험용 제작 자료</span>
    <span>Explain-It Sample PDF · 3/3</span>
  </div>
  <h2>4. 교착 상태 탐지(Detection) 및 회복(Recovery)</h2>
  <p>예방과 회피는 자원 이용률 저하나 사전 최대 요구량 파악의 어려움이 있어, 많은 범용 운영체제와 DBMS는 교착 상태 발생을 허용하되 주기적으로 탐지하고 회복하는 방식을 사용합니다.</p>
  <ul>
    <li><strong>탐지(Detection)</strong>: 자원 유형별 인스턴스가 1개인 경우 대기 그래프(Wait-for Graph)에서 사이클 탐색 알고리즘(O(n^2))으로 교착 상태를 찾습니다. 다중 인스턴스 자원은 은행원 알고리즘과 유사한 가용 자원 시뮬레이션으로 탐지합니다.</li>
    <li><strong>프로세스 종료를 통한 회복</strong>: 교착 상태에 연루된 모든 프로세스를 일괄 종료하거나, 사이클이 해소될 때까지 우선순위·실행 시간·보유 자원량 등을 기준으로 희생자(Victim)를 하나씩 선택해 종료합니다.</li>
    <li><strong>자원 선점을 통한 회복</strong>: 희생자 프로세스로부터 자원을 빼앗아 다른 프로세스에 할당하고, 자원을 빼앗긴 프로세스는 안전한 이전 체크포인트로 롤백(Rollback)합니다. 동일 프로세스가 반복적으로 희생자로 선택되지 않도록 롤백 횟수를 비용 함수에 포함해 기아를 방지해야 합니다.</li>
  </ul>

  <h2>5. 교착 상태(Deadlock)와 기아(Starvation)의 핵심 비교</h2>
  <p>교착 상태는 프로세스들 간의 상호 순환 대기로 인해 <strong>관련 프로세스 모두가 영구히 진행 불가</strong> 상태에 빠진 현상입니다. 반면 기아(Starvation) 또는 무한 봉쇄(Indefinite Blocking)는 우선순위 스케줄링이나 자원 선점 정책 때문에 특정 프로세스가 자원을 계속 할당받지 못해 지연되는 현상으로, 다른 프로세스들은 정상적으로 실행됩니다. 기아는 대기 시간에 따라 우선순위를 점진적으로 높이는 에이징(Aging) 기법으로 완화할 수 있습니다.</p>
  <div class="footer">Explain-It 체험용 제작 자료 (실제 대학 배포 자료 아님)</div>
</section>
</body></html>`;

const DB_ACID_HTML = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>${BASE_CSS}</style></head><body>
<section class="page">
  <div class="banner">
    <span>데이터베이스 핵심 강의노트 · 체험용 제작 자료</span>
    <span>Explain-It Sample PDF · 1/3</span>
  </div>
  <h1>데이터베이스: 트랜잭션과 ACID, 그리고 복구 원리</h1>
  <p>본 문서는 Explain-It 역설명 학습 체험을 위해 제작된 학습용 강의노트입니다. 관계형 데이터베이스에서 데이터 무결성을 보장하는 트랜잭션의 ACID 특성, 동시성 격리 문제, COMMIT/ROLLBACK 및 WAL 기반 복구 메커니즘을 다룹니다.</p>

  <h2>1. 트랜잭션과 원자성(Atomicity) · 지속성(Durability)</h2>
  <p>트랜잭션(Transaction)은 데이터베이스의 상태를 변화시키는 하나의 논리적 작업 단위입니다. 예를 들어 계좌 A에서 10만 원을 출금하고 계좌 B에 10만 원을 입금하는 두 개의 UPDATE 연산은 분리될 수 없는 단일 트랜잭션으로 묶여야 합니다.</p>
  <ul>
    <li><strong>원자성(Atomicity)</strong>: 트랜잭션에 포함된 모든 연산은 전부 성공적으로 반영되거나(All), 중간에 오류가 발생하면 전혀 실행되지 않은 것처럼 전부 취소되어야(Nothing) 합니다. 부분 반영으로 인해 돈이 사라지거나 중복 생성되는 상태를 막습니다.</li>
    <li><strong>지속성(Durability)</strong>: 트랜잭션이 성공적으로 COMMIT된 이후에는 정전이나 시스템 장애가 발생하더라도 그 변경 결과가 손실되지 않고 영구적으로 보존되어야 합니다.</li>
  </ul>
  <div class="callout">
    <strong>주의할 오개념:</strong> 지속성(Durability)은 COMMIT 시점에 변경된 데이터 페이지를 무조건 디스크에 즉시 덮어써서만 달성되는 것이 아닙니다. 실제 DBMS는 성능과 안전성을 위해 변경 이력을 순차 로그(WAL)에 먼저 디스크 기록(fsync)하여 장애 복구 시 재실행(Redo)할 수 있도록 보장합니다.
  </div>
  <div class="footer">Explain-It 체험용 제작 자료 (실제 대학 배포 자료 아님)</div>
</section>

<section class="page">
  <div class="banner">
    <span>데이터베이스 핵심 강의노트 · 체험용 제작 자료</span>
    <span>Explain-It Sample PDF · 2/3</span>
  </div>
  <h2>2. 일관성(Consistency)과 격리성(Isolation)</h2>
  <p><strong>일관성(Consistency)</strong>은 트랜잭션 실행 전과 실행 후에 데이터베이스가 정의된 모든 무결성 제약 조건(기본키, 외래키, CHECK 제약, 잔액 합계 보존 규칙 등)을 만족하는 유효한 상태를 유지해야 한다는 성질입니다. 원자성·격리성·지속성은 DBMS가 주로 보장하지만, 일관성은 DBMS 제약 조건과 애플리케이션 로직이 함께 지켜야 합니다.</p>
  <p><strong>격리성(Isolation)</strong>은 여러 트랜잭션이 동시에 실행될 때 각 트랜잭션이 서로의 중간 연산 결과에 간섭하지 않도록 보장하는 성질입니다. 격리 수준이 낮으면 다음과 같은 동시성 이상 현상이 발생합니다.</p>
  <ul>
    <li><strong>Dirty Read</strong>: 아직 COMMIT되지 않은 다른 트랜잭션의 변경 데이터를 읽는 현상입니다. 상대 트랜잭션이 ROLLBACK하면 존재하지 않았던 잘못된 값을 기준으로 처리하게 됩니다.</li>
    <li><strong>Non-Repeatable Read</strong>: 한 트랜잭션 안에서 같은 행(Row)을 두 번 조회했는데, 그 사이에 다른 트랜잭션이 해당 행을 수정·COMMIT하여 조회 결과가 달라지는 현상입니다.</li>
    <li><strong>Phantom Read</strong>: 같은 조건으로 범위 조회를 두 번 수행할 때, 다른 트랜잭션이 조건에 맞는 새 행을 삽입·COMMIT하여 이전에는 없던 유령 행이 나타나는 현상입니다.</li>
  </ul>
  <p>SQL 표준은 성능과 정합성의 균형을 위해 READ UNCOMMITTED, READ COMMITTED, REPEATABLE READ, SERIALIZABLE 4단계 격리 수준을 제공하며, 격리 수준이 높을수록 동시성 이상은 줄어들지만 잠금 경합이나 MVCC 오버헤드가 커질 수 있습니다.</p>
  <div class="footer">Explain-It 체험용 제작 자료 (실제 대학 배포 자료 아님)</div>
</section>

<section class="page">
  <div class="banner">
    <span>데이터베이스 핵심 강의노트 · 체험용 제작 자료</span>
    <span>Explain-It Sample PDF · 3/3</span>
  </div>
  <h2>3. COMMIT / ROLLBACK과 WAL(Write-Ahead Logging) 복구</h2>
  <p>트랜잭션은 성공 시 <strong>COMMIT</strong>으로 변경 사항을 확정하고, 오류나 제약 조건 위반 시 <strong>ROLLBACK</strong>으로 트랜잭션 시작 이전의 일관된 상태로 되돌립니다.</p>
  <ul>
    <li><strong>WAL(Write-Ahead Logging) 원칙</strong>: 메모리 버퍼 풀의 데이터 페이지를 디스크에 반영하기 전에, 반드시 해당 변경 내용을 담은 로그 레코드를 비휘발성 디스크의 로그 파일에 먼저 기록해야 합니다.</li>
    <li><strong>Undo 로그와 원자성(ROLLBACK)</strong>: 트랜잭션이 중단되거나 미완료 상태에서 시스템 장애가 나면, Undo 로그에 기록된 변경 전 값(Before-Image)을 이용해 미커밋 변경을 원상 복구하여 원자성을 보장합니다.</li>
    <li><strong>Redo 로그와 지속성(COMMIT)</strong>: COMMIT은 완료되었으나 버퍼 풀의 데이터 페이지가 아직 디스크에 내려가지 못한 상태에서 장애가 발생하면, Redo 로그에 기록된 변경 후 값(After-Image)을 재적용하여 지속성을 보장합니다.</li>
  </ul>
  <div class="callout">
    <strong>핵심 정리:</strong> ROLLBACK은 Undo를 통해 원자성(Atomicity)을 지키고, WAL 기반 Redo는 COMMIT된 결과의 지속성(Durability)을 지킵니다. 두 메커니즘을 혼동하지 않는 것이 트랜잭션 복구 이해의 핵심입니다.
  </div>
  <div class="footer">Explain-It 체험용 제작 자료 (실제 대학 배포 자료 아님)</div>
</section>
</body></html>`;

async function generate() {
  await mkdir(OUT_DIR, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  try {
    const docs = [
      { file: "os-deadlock-lecture.pdf", html: OS_DEADLOCK_HTML },
      { file: "db-transaction-acid-lecture.pdf", html: DB_ACID_HTML },
    ];
    for (const d of docs) {
      const page = await browser.newPage();
      await page.setContent(d.html, { waitUntil: "networkidle" });
      const outPath = path.join(OUT_DIR, d.file);
      await page.pdf({
        path: outPath,
        format: "A4",
        printBackground: true,
        preferCSSPageSize: true,
      });
      await page.close();
      console.log(`Generated: ${outPath}`);
    }
  } finally {
    await browser.close();
  }
}

generate().catch((err) => {
  console.error(err);
  process.exit(1);
});
