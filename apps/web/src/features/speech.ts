interface BrowserSpeechRecognitionEvent {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      0: { transcript: string };
    };
  };
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

function getRecognitionCtor(): SpeechRecognitionCtor | undefined {
  if (typeof window === "undefined") return undefined;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition;
}

export function supportsSpeechSynthesis(): boolean {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof SpeechSynthesisUtterance !== "undefined"
  );
}

export function stopSpeaking(): void {
  if (!supportsSpeechSynthesis()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore synthesis cancellation errors.
  }
}

export function speakKorean(text: string, onEnd?: () => void): boolean {
  if (!supportsSpeechSynthesis() || !text.trim()) return false;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "ko-KR";
    utterance.rate = 0.95;
    utterance.onend = () => onEnd?.();
    utterance.onerror = () => onEnd?.();
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    onEnd?.();
    return false;
  }
}

export function supportsSpeechRecognition(): boolean {
  return Boolean(getRecognitionCtor());
}

export interface VoiceSession {
  start(): void;
  stop(): void;
}

export function createKoreanRecognizer(handlers: {
  onTranscript: (finalChunk: string, interimChunk: string) => void;
  onError?: (message: string) => void;
  onEnd?: () => void;
}): VoiceSession | null {
  const Ctor = getRecognitionCtor();
  if (!Ctor) return null;

  const recognition = new Ctor();
  recognition.lang = "ko-KR";
  recognition.continuous = true;
  recognition.interimResults = true;

  recognition.onresult = (event) => {
    let finalChunk = "";
    let interimChunk = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      const text = result[0]?.transcript ?? "";
      if (result.isFinal) finalChunk += text;
      else interimChunk += text;
    }
    handlers.onTranscript(finalChunk.trim(), interimChunk.trim());
  };

  recognition.onerror = (event) => {
    const code = event.error ?? "unknown";
    if (code === "not-allowed" || code === "service-not-allowed") {
      handlers.onError?.("마이크 권한이 차단되어 있어요. 브라우저 설정에서 마이크를 허용해 주세요.");
    } else if (code === "no-speech") {
      handlers.onError?.("목소리가 들리지 않았어요. 마이크에 가까이 대고 다시 말씀해 주세요.");
    } else if (code !== "aborted") {
      handlers.onError?.("음성 인식을 잠시 이용할 수 없어요. 키보드로 입력해 주세요.");
    }
  };

  recognition.onend = () => {
    handlers.onEnd?.();
  };

  return {
    start() {
      recognition.start();
    },
    stop() {
      try {
        recognition.stop();
      } catch {
        // Ignore stop calls when already inactive.
      }
    },
  };
}
