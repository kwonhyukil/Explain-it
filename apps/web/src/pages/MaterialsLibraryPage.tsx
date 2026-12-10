import { useEffect, useState } from "react";
import { useAppContext } from "../appContext";
import { Icon } from "../components/Icon";
import { PdfUploadDropzone } from "../components/materials/PdfUploadDropzone";
import {
  Badge,
  Button,
  ErrorState,
  formatDate,
  Heading,
} from "../components/UiPrimitives";
import { masterySummary } from "../features/achievements";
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
  getUserConcepts,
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
  const userConcepts = getUserConcepts(workspace);
  const mastery = masterySummary(state.sessions, userConcepts);

  const [selectedSubjectId, setSelectedSubjectId] = useState<string>("all");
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

  const filteredMaterials = [...workspace.materials]
    .filter(
      (m) => selectedSubjectId === "all" || m.subjectId === selectedSubjectId,
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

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
    <div className="v36-page-stack">
      <Heading
        eyebrow="내 강의실"
        title="나의 강의자료와 학습 공간"
        detail="등록한 PDF 강의자료를 선택하면 자동 생성된 개념 로드맵에서 바로 역설명 학습을 시작할 수 있어요."
        action={
          workspace.materials.length > 0 ? (
            <Button onClick={() => setShowUploader((v) => !v)}>
              <Icon name={showUploader ? "close" : "upload"} size={16} />
              {showUploader ? "업로드 닫기" : "새 PDF 추가"}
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

          <div className="v4-material-grid">
            {filteredMaterials.map((mat) => {
              const subj = getSubjectById(mat.subjectId, workspace);
              const concepts = getMaterialConcepts(mat.id, workspace);
              const masteredCount = concepts.filter((c) =>
                mastery.masteredConceptIds.includes(c.id),
              ).length;
              const serverSt = indexMap[mat.id];
              const isStale = serverSt?.index_status === "STALE";

              return (
                <article key={mat.id} className="v4-material-card library">
                  <div className="v4-material-card-badges">
                    <Badge tone="violet">
                      {subj?.name ?? mat.inferredSubjectName ?? "내 강의자료"}
                    </Badge>
                    {mat.isSampleMaterial && (
                      <Badge tone="amber">
                        {mat.sampleDisclaimer ?? "체험용 제작 자료"}
                      </Badge>
                    )}
                    <Badge
                      tone={
                        isStale
                          ? "amber"
                          : mat.blueprintStatus === "ready"
                            ? "green"
                            : "slate"
                      }
                    >
                      {isStale
                        ? "재준비 필요"
                        : mat.blueprintStatus === "ready"
                          ? "AI 학습 준비됨"
                          : "규칙 기반 로드맵"}
                    </Badge>
                  </div>

                  <h3>{mat.title}</h3>
                  <p className="v4-material-summary">
                    {mat.summaryOneLine ??
                      `${mat.pageCount}쪽 강의자료에서 ${concepts.length}개 개념을 구성했습니다.`}
                  </p>

                  <div className="v4-material-meta-row">
                    <span>
                      <Icon name="fileText" size={14} /> {mat.pageCount}쪽
                    </span>
                    <span>
                      <Icon name="layers" size={14} /> 개념 {concepts.length}개
                    </span>
                    <span>
                      <Icon name="check" size={14} /> 완료 {masteredCount}/
                      {concepts.length}
                    </span>
                  </div>

                  <div className="v4-material-card-foot">
                    <small>{formatDate(mat.updatedAt)}</small>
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
                          <Button
                            kind="ghost"
                            ariaLabel={`${mat.title} 삭제`}
                            onClick={() => setDeleteConfirmId(mat.id)}
                          >
                            <Icon name="trash" size={14} />
                          </Button>
                          <Button
                            onClick={() =>
                              navigate(`/materials/${encodeURIComponent(mat.id)}`)
                            }
                          >
                            학습 시작 <Icon name="arrow" size={15} />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      ) : (
        <div className="v4-demo-escape-strip">
          <span>
            오프라인 비상 시연이나 사전 시나리오 체험이 필요하신가요?
          </span>
          <Button
            kind="ghost"
            onClick={() => navigate("/settings?tab=demo")}
          >
            시연 설정 열기 <Icon name="arrow" size={14} />
          </Button>
        </div>
      )}
    </div>
  );
}
