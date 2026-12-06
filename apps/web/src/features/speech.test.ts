import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createKoreanRecognizer,
  speakKorean,
  supportsSpeechRecognition,
  supportsSpeechSynthesis,
} from "./speech";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("브라우저 음성 입출력 유틸리티", () => {
  it("음성 API가 없는 환경에서도 예외 없이 미지원을 반환한다", () => {
    expect(supportsSpeechRecognition()).toBe(false);
    expect(supportsSpeechSynthesis()).toBe(false);
    expect(speakKorean("테스트 문장")).toBe(false);
    expect(createKoreanRecognizer({ onTranscript: () => {} })).toBeNull();
  });

  it("SpeechRecognition이 존재하면 한국어 인식기를 생성해 결과를 전달한다", () => {
    const start = vi.fn();
    const stop = vi.fn();
    const created: FakeRecognition[] = [];

    class FakeRecognition {
      lang = "";
      continuous = false;
      interimResults = false;
      onresult: ((e: unknown) => void) | null = null;
      onerror = null;
      onend = null;
      start = start;
      stop = stop;
      constructor() {
        created.push(this);
      }
    }

    vi.stubGlobal("window", { webkitSpeechRecognition: FakeRecognition });
    expect(supportsSpeechRecognition()).toBe(true);

    const onTranscript = vi.fn();
    const session = createKoreanRecognizer({ onTranscript });
    expect(session).not.toBeNull();
    session!.start();
    expect(start).toHaveBeenCalledTimes(1);
    const instance = created[0];
    expect(instance?.lang).toBe("ko-KR");

    instance?.onresult?.({
      resultIndex: 0,
      results: {
        length: 1,
        0: { isFinal: true, 0: { transcript: "원자성은 전부 성공하거나 취소됩니다" } },
      },
    });
    expect(onTranscript).toHaveBeenCalledWith(
      "원자성은 전부 성공하거나 취소됩니다",
      "",
    );
    session!.stop();
    expect(stop).toHaveBeenCalledTimes(1);
  });
});
