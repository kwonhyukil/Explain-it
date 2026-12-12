import { useEffect, useState } from "react";
import { useAppContext } from "../appContext";
import { Icon } from "../components/Icon";
import { PdfUploadDropzone } from "../components/materials/PdfUploadDropzone";
import {
  Badge,
  Button,
  Empty,
  ErrorState,
  formatDate,
  Heading,
} from "../components/UiPrimitives";
import { materialActivity } from "../components/materials/materialActivity";
import { useAppNavigate } from "../navigation";
import {
  deleteMaterialIndexOnServer,
  listIndexedMaterials,
  readLocalAiSettings,
  recordPendingIndexDelete,
  retryPendingIndexDeletes,
  type ServerMaterialIndexStatus,
} from "../services/LocalAIService";
import { deleteMaterialTransaction } from "../services/materialOperationService";
import {
  getMaterialConcepts,
  getSubjectById,
  getUserSubjects,
} from "../services/workspaceService";

export default function MaterialsLibraryPage() {
  const {
    state,
    workspace,
    aiMode,
    refreshWorkspace,
    pendingIndexDeletes,
    refreshPendingIndexDeletes,
  } = useAppContext();
  const navigate = useAppNavigate();

  const userSubjects = getUserSubjects(workspace);
  const activity = new Map(workspace.materials.map(m => [m.id, materialActivity(state.sessions, m)]));

  const [selectedSubjectId, setSelectedSubjectId] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [showUploader, setShowUploader] = useState(
    workspace.materials.length === 0,
  );
  const [indexMap, setIndexMap] = useState<
    Record<string, ServerMaterialIndexStatus>
  >({});
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [syncingDeletes, setSyncingDeletes] = useState(false);

  const matSig = workspace.materials
    .map((m) => `${m.id}:${m.version}`)
    .join("|");

  useEffect(() => {
    if (workspace.materials.length === 0) {
      setShowUploader(true);
      return;
    }
    let active = true;
    const loadServerStatus = async () => {
      try {
        const settings = readLocalAiSettings();
        const docs = await listIndexedMaterials(
          undefined,
          fetch,
          settings.selectedEmbedModel || undefined,
        );
        if (!active) return;
        const map: Record<string, ServerMaterialIndexStatus> = {};
        for (const d of docs) map[d.document_id] = d;
        setIndexMap(map);
      } catch {
        // Offline mode: keep quiet
      }
    };
    void loadServerStatus();
    return () => {
      active = false;
    };
  }, [matSig, aiMode]);

  const sortedMaterials = [...workspace.materials].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  );
  const mostRecentId = [...activity.values()].map(a => a.last).filter(Boolean)
    .sort((a,b) => b.updatedAt.localeCompare(a.updatedAt))[0]?.materialId;

  const filteredMaterials = sortedMaterials.filter((m) => {
    if (selectedSubjectId !== "all" && m.subjectId !== selectedSubjectId) {
      return false;
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    const subjName =
      getSubjectById(m.subjectId, workspace)?.name ??
      m.inferredSubjectName ??
      "";
    return `${m.title} ${subjName} ${m.summaryOneLine ?? ""}`
      .toLowerCase()
      .includes(q);
  });

  const handleDelete = async (materialId: string) => {
    setDeleteError(null);
    const target = workspace.materials.find((m) => m.id === materialId);
    const wasIndexed = Boolean(indexMap[materialId]);
    try {
      await deleteMaterialTransaction(materialId);
      const serverRes = await deleteMaterialIndexOnServer(materialId);
      if (
        !serverRes.ok &&
        (wasIndexed ||
          aiMode === "local_ai" ||
          ((serverRes.status ?? 0) > 0 && serverRes.status !== 404))
      ) {
        recordPendingIndexDelete(
          materialId,
          serverRes.error ?? `HTTP ${serverRes.status ?? "network"}`,
          target?.title ?? materialId,
        );
        refreshPendingIndexDeletes();
      }
      setDeleteConfirmId(null);
      refreshWorkspace();
    } catch (err) {
      setDeleteError(
        err instanceof Error
          ? err.message
          : "자료를 삭제하지 못했어요. 다시 시도해 주세요.",
      );
    }
  };

  const handleRetryDeletes = async () => {
    if (syncingDeletes) return;
    setSyncingDeletes(true);
    try {
      await retryPendingIndexDeletes();
      refreshPendingIndexDeletes();
    } finally {
      setSyncingDeletes(false);
    }
  };

  return (
    <div className="v36-page-stack studio-library">
      <Heading
        eyebrow="Learning Library"
        title="내 학습자료"
        detail="저장한 자료에서 공부할 개념을 선택하거나 지난 학습을 이어가세요."
        action={
          workspace.materials.length > 0 ? (
            <Button onClick={() => setShowUploader((v) => !v)}>
              <Icon name={showUploader ? "close" : "upload"} size={16} />
              {showUploader ? "업로드 닫기" : "새 자료 추가"}
            </Button>
          ) : undefined
        }
      />

      {/* P0-03 Pending Server Delete Sync Banner */}
      {pendingIndexDeletes.length > 0 && (
        <ErrorState
          title={`삭제 동기화 대기 중 (${pendingIndexDeletes.length}건)`}
          detail={`브라우저에서 삭제한 자료(${pendingIndexDeletes.map((p) => p.title ?? p.documentId).join(", ")})의 로컬 서버 색인이 아직 정리되지 않았어요. 동기화를 마칠 때까지 해당 자료의 로컬 AI 평가는 잠시 차단돼요.`}
          actions={
            <Button
              kind="secondary"
              disabled={syncingDeletes}
              onClick={() => void handleRetryDeletes()}
            >
              <Icon name="refresh" size={14} />
              {syncingDeletes ? "동기화 중..." : "다시 동기화"}
            </Button>
          }
        />
      )}

      {deleteError && <ErrorState title="자료 삭제 실패" detail={deleteError} />}

      {showUploader && (
        <section className="v36-card" aria-label="새 강의자료 등록">
          <PdfUploadDropzone
            compact
            onCompleted={() => setShowUploader(false)}
          />
        </section>
      )}

      {workspace.materials.length > 0 ? (
        <>
          <div className="v41-library-toolbar">
            <div className="v41-search-box">
              <span className="v41-search-icon" aria-hidden="true">
                <Icon name="search" size={16} />
              </span>
              <input
                type="search"
                aria-label="강의자료 검색"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="강의자료 제목이나 과목명으로 검색..."
              />
            </div>

            {userSubjects.length > 1 && (
              <div className="v4-filter-pills" role="tablist" aria-label="과목 필터">
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedSubjectId === "all"}
                  className={`v4-filter-pill ${selectedSubjectId === "all" ? "active" : ""}`}
                  onClick={() => setSelectedSubjectId("all")}
                >
                  전체 <b>{workspace.materials.length}</b>
                </button>
                {userSubjects.map((subj) => {
                  const count = workspace.materials.filter(
                    (m) => m.subjectId === subj.id,
                  ).length;
                  if (count === 0) return null;
                  return (
                    <button
                      key={subj.id}
                      type="button"
                      role="tab"
                      aria-selected={selectedSubjectId === subj.id}
                      className={`v4-filter-pill ${selectedSubjectId === subj.id ? "active" : ""}`}
                      onClick={() => setSelectedSubjectId(subj.id)}
                    >
                      {subj.name} <b>{count}</b>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {filteredMaterials.length === 0 ? (
            <Empty
              title="검색 조건에 맞는 강의자료가 없어요"
              detail="다른 검색어나 과목 필터로 다시 확인해 보세요."
              action={
                <Button
                  kind="secondary"
                  onClick={() => {
                    setSearchQuery("");
                    setSelectedSubjectId("all");
                  }}
                >
                  필터 초기화
                </Button>
              }
            />
          ) : (
            <div className="v4-material-grid">
              {filteredMaterials.map((mat) => {
                const subj = getSubjectById(mat.subjectId, workspace);
                const concepts = getMaterialConcepts(mat.id, workspace);
                const { passed, last, unfinished } = activity.get(mat.id)!;
                const masteredCount = concepts.filter(c => passed.has(c.id)).length;
                const pct =
                  concepts.length > 0
                    ? Math.round((masteredCount / concepts.length) * 100)
                    : 0;
                const serverSt = indexMap[mat.id];
                const isStale = serverSt?.index_status === "STALE";
                const isMostRecent =
                  mostRecentId === mat.id && workspace.materials.length > 1;

                return (
                  <article key={mat.id} className="v4-material-card library">
                    <div className="v4-material-card-badges">
                      <Badge tone="violet">
                        {subj?.name ?? mat.inferredSubjectName ?? "내 강의자료"}
                      </Badge>
                      {isMostRecent && <Badge tone="teal">최근 학습</Badge>}
                      {mat.isSampleMaterial && (
                        <Badge tone="amber">
                          {mat.sampleDisclaimer ?? "체험용 제작 자료"}
                        </Badge>
                      )}
                      {isStale && <Badge tone="amber">재준비 필요</Badge>}
                    </div>

                    <h3>{mat.title}</h3>
                    {unfinished && <p className="library-next44">
                      이어서 공부할 개념 · {unfinished.conceptTitleSnapshot ?? concepts.find(c => c.id === unfinished.conceptId)?.title ?? "진행 중인 주제"}
                    </p>}

                    <div className="v41-card-progress">
                      <div className="v41-card-progress-head">
                        <span>
                          {mat.pageCount}쪽 · 핵심 개념 {concepts.length}개
                        </span>
                        <strong>
                          {concepts.length ? `응용 통과 ${masteredCount}/${concepts.length} (${pct}%)` : "개념 추가 필요"}
                        </strong>
                      </div>
                      <div className="v41-progress-track">
                        <div
                          className="v41-progress-fill"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    <div className="v4-material-card-foot">
                      <small>{last ? `최근 학습 ${formatDate(last.updatedAt)}` : `등록 ${formatDate(mat.createdAt)}`}</small>
                      <div className="v4-material-card-actions">
                        {deleteConfirmId === mat.id ? (
                          <>
                            <Button
                              kind="danger"
                              onClick={() => void handleDelete(mat.id)}
                            >
                              삭제 확인
                            </Button>
                            <Button
                              kind="ghost"
                              onClick={() => setDeleteConfirmId(null)}
                            >
                              취소
                            </Button>
                          </>
                        ) : (
                          <>
                            <details className="v41-card-menu">
                              <summary aria-label={`${mat.title} 관리 메뉴`}>
                                관리
                              </summary>
                              <div className="v41-card-menu-popover">
                                {mat.summaryOneLine && <p className="library-note44">{mat.summaryOneLine}</p>}
                                <Button
                                  kind="ghost"
                                  onClick={() =>
                                    navigate(
                                      `/materials/${encodeURIComponent(mat.id)}`,
                                    )
                                  }
                                >
                                  <Icon name="fileText" size={14} /> 로드맵·원문 보기
                                </Button>
                                <Button
                                  kind="ghost"
                                  ariaLabel={`${mat.title} 삭제`}
                                  onClick={() => setDeleteConfirmId(mat.id)}
                                >
                                  <Icon name="trash" size={14} /> 자료 삭제
                                </Button>
                              </div>
                            </details>
                            <Button onClick={() => navigate(unfinished
                              ? `/learn/session/${unfinished.id}` : `/materials/${encodeURIComponent(mat.id)}`)}>
                              {unfinished ? "이어서 학습하기" : "학습하기"} <Icon name="arrow" size={15} />
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <div className="v4-demo-escape-strip">
          <span>
            오프라인 비상 시연이나 사전 시나리오 체험이 필요하신가요?
          </span>
          <Button
            kind="ghost"
            onClick={() => navigate("/demo")}
          >
            시연 설정 열기 <Icon name="arrow" size={14} />
          </Button>
        </div>
      )}
    </div>
  );
}
