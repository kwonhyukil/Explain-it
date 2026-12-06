import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearAllMaterialChunks,
  getMaterialChunks,
  saveMaterialChunks,
} from "../infrastructure/materialStore";
import { createSession, submit } from "../scenarioEngine";
import { extractPastedText, toLearningMaterialMeta } from "./documentService";
import {
  clearWorkspaceState,
  getAllConcepts,
  getAllSubjects,
  getSubjectDeleteImpact,
  readWorkspaceState,
  resolveConcept,
  workspaceService,
} from "./workspaceService";

describe("WorkspaceService — 과목·자료·개념 CRUD 및 참조 무결성", () => {
  const store = new Map<string, string>();
  beforeEach(async () => {
    store.clear();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    });
    clearWorkspaceState();
    await clearAllMaterialChunks();
  });

  it("기본 4개 과목과 32개 기본 개념을 제공하고 사용자 과목 생성·수정·중복 차단을 처리한다", () => {
    const subjects = getAllSubjects(readWorkspaceState());
    expect(subjects.map((s) => s.id)).toEqual([
      "db",
      "ai-agent",
      "programming-basics",
      "spring-oop",
    ]);
    expect(getAllConcepts(readWorkspaceState())).toHaveLength(32);

    const { subject } = workspaceService.createSubject({
      name: "운영체제",
      description: "프로세스와 메모리 관리",
    });
    expect(subject.isBuiltIn).toBe(false);
    expect(getAllSubjects()).toHaveLength(5);

    // 중복 이름 과목 생성 차단
    expect(() =>
      workspaceService.createSubject({ name: "운영체제" }),
    ).toThrow(/이미 같은 이름/);

    // 과목 이름 수정
    workspaceService.updateSubject(subject.id, {
      name: "운영체제 심화",
      description: "가상 메모리 포함",
    });
    expect(getAllSubjects().find((s) => s.id === subject.id)?.name).toBe(
      "운영체제 심화",
    );
  });

  it("과목 삭제 전 연결 자료·개념·학습 기록 영향을 계산하고 삭제 후에도 과거 세션의 스냅샷 참조 무결성을 유지한다", async () => {
    const { subject } = workspaceService.createSubject({
      name: "컴퓨터 네트워크",
    });
    const extraction = extractPastedText({
      title: "TCP 3-Way Handshake 노트",
      text: "TCP는 연결 지향 프로토콜이며 3-Way Handshake로 연결을 수립합니다. SYN, SYN-ACK, ACK 패킷을 교환합니다.",
      subjectId: subject.id,
    });
    await saveMaterialChunks(extraction.documentId, extraction.chunks);
    const { concept } = workspaceService.createConcept({
      subjectId: subject.id,
      title: "TCP 3-Way Handshake",
      linkedMaterialIds: [extraction.documentId],
      linkedChunkIds: extraction.chunks.map((c) => c.chunkId),
    });
    const meta = toLearningMaterialMeta(extraction, subject.id, [concept.id]);
    workspaceService.registerMaterial(meta);

    // 이 개념으로 실제 자기설명 학습 세션 생성
    let session = createSession("misconception", concept.id, "free", "deep", undefined, undefined, {
      subjectId: subject.id,
      subjectTitleSnapshot: subject.name,
      conceptTitleSnapshot: concept.title,
      materialId: meta.id,
      materialTitleSnapshot: meta.title,
      sessionEvaluationMode: "self_check",
    });
    session = submit(session, "SYN, SYN-ACK, ACK 순으로 연결을 수립합니다.", 80);

    const impact = getSubjectDeleteImpact(
      subject.id,
      readWorkspaceState(),
      [session],
    );
    expect(impact.canDelete).toBe(true);
    expect(impact.materialCount).toBe(1);
    expect(impact.conceptCount).toBe(1);
    expect(impact.sessionCount).toBe(1);

    // 기본 제공 과목 삭제는 차단됨
    const dbImpact = getSubjectDeleteImpact("db", readWorkspaceState(), []);
    expect(dbImpact.canDelete).toBe(false);

    // 사용자 과목 삭제 후 자료 청크는 정리되지만, 과거 세션은 스냅샷으로 깨지지 않고 해석됨
    await workspaceService.deleteSubject(subject.id);
    expect(getAllSubjects().some((s) => s.id === subject.id)).toBe(false);
    expect(await getMaterialChunks(extraction.documentId)).toEqual([]);

    const resolved = resolveConcept(session.conceptId, readWorkspaceState(), {
      title: session.conceptTitleSnapshot,
      course: session.subjectTitleSnapshot,
      subjectId: session.subjectId,
    });
    expect(resolved.title).toBe("TCP 3-Way Handshake");
    expect(resolved.course).toBe("컴퓨터 네트워크");
  });

  it("동일 해시 자료 중복 등록을 감지하고 명시적 버전 업 시 v2로 저장한다", () => {
    const ext = extractPastedText({
      title: "LangGraph 노트",
      text: "LangGraph의 Fan-out은 병렬 분기를 만들고 Fan-in은 Reducer로 결과를 합칩니다.",
      subjectId: "ai-agent",
    });
    const meta = toLearningMaterialMeta(ext, "ai-agent", []);
    workspaceService.registerMaterial(meta);

    // 중복 기본 차단
    expect(() => workspaceService.registerMaterial(meta)).toThrow(/이미 같은 내용/);

    // 새 버전 허용 시 v2로 고유 ID 발급
    const { material: v2 } = workspaceService.registerMaterial(meta, {
      allowDuplicateAsNewVersion: true,
    });
    expect(v2.version).toBe(2);
    expect(v2.id).not.toBe(meta.id);
  });
});
