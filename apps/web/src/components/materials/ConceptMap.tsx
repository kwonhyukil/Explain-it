// Illustration coordinates represent concept relationships, never student scores.
export function ConceptMap() {
  return (
    <div aria-hidden="true" className="studio-map">
      <svg viewBox="0 0 444 186" fill="none">
        <defs>
          <linearGradient id="connecting" x1="0" y1="0" x2="1" y2="0">
            <stop stopColor="var(--color-primary-soft)" />
            <stop offset="1" stopColor="var(--studio-cyan)" />
          </linearGradient>
        </defs>
        <g stroke="url(#connecting)" strokeWidth="2">
          <path d="M42 42C127 42 133 95 222 95S296 51 362 51" />
          <path d="M98 95H222" />
          <path d="M52 154C111 154 151 95 222 95S304 143 362 143" strokeDasharray="5 5" />
        </g>
        <g fill="var(--studio-midnight)" stroke="var(--color-primary-soft)" strokeWidth="2">
          <circle cx="42" cy="42" r="7" />
          <circle cx="98" cy="95" r="5" />
          <circle cx="52" cy="154" r="7" />
        </g>
        <circle cx="222" cy="95" r="39" stroke="currentColor" strokeDasharray="5 4" opacity=".5" />
        <circle cx="222" cy="95" r="23" fill="url(#connecting)" />
        <circle cx="222" cy="95" r="14" fill="var(--studio-midnight)" />
        <circle cx="222" cy="95" r="5" fill="var(--studio-cyan)" />
        {[51,143].map(y => (
          <g key={y} stroke={y === 51 ? "var(--studio-mint)" : "var(--studio-cyan)"}>
            <circle cx="398" cy={y} r="9" strokeWidth="2" />
            <circle cx="398" cy={y} r="3" strokeWidth="4" />
          </g>
        ))}
        <g textAnchor="middle" fontSize="13" fill="currentColor">
          <text x="53" y="19">기존 지식</text>
          <text x="222" y="158">설명 · AI 피드백</text>
          <text x="352" y="29">오개념 교정</text>
          <text x="352" y="170">응용 연습</text>
        </g>
      </svg>
      <svg className="studio-mini-map" viewBox="0 0 82 20" fill="none">
        <path d="M6 11C20 1 27 21 41 11S59 6 76 11" stroke="currentColor" strokeWidth="2" />
        <circle cx="6" cy="11" r="3" fill="currentColor" />
        <circle cx="41" cy="11" r="5" fill="var(--studio-cyan)" />
        <circle cx="76" cy="11" r="4" fill="var(--studio-mint)" />
      </svg>
    </div>
  );
}
