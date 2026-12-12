import { Icon } from "../Icon";

export function PreparationSteps({ selected = false, analyzing = false }: { selected?: boolean; analyzing?: boolean }) {
  const current = selected ? 3 : analyzing ? 2 : 1;
  return (
    <ol className="studio-stepper" aria-label="학습 준비 순서">
      {["자료 등록", "개념 추출", "주제 선택", "학습 시작"].map((label, index) => (
        <li key={label} aria-current={index + 1 === current ? "step" : undefined}>
          <span>{index + 1 < current ? <Icon name="check" size={17} /> : index + 1}</span>
          {label}{index + 1 < current && <span className="sr-only"> 완료</span>}
        </li>
      ))}
    </ol>
  );
}
