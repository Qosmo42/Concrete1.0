# Changelog

[简体中文](CHANGELOG.md) | [English](CHANGELOG_EN.md) | [日本語](CHANGELOG_JA.md) | 한국어 · [README로 돌아가기](README_KO.md)

이 문서는 Tressform 각 버전의 업데이트 요약을 정리한 인덱스입니다. 버전 제목을 클릭하면 상세 릴리스 노트와 해당 버전의 비교 아카이브를 확인할 수 있습니다.

---

## [V0.4](changelog/v0.4_KO.md) (2026-12-28)

- **3단계 다각도 시각 검토 및 자율 재작업([visual-review.md](references/visual-review.md))**: 기초 형태, 레이어 결합 후, 최종본 세 단계에 시각 검토 루프를 도입했습니다. 기술 검사를 통과했더라도 보이는 문제에 따라 수정·재분할·부분 재구축을 선택하고 전체 레이어 복구 후 동일 카메라로 재검증합니다.
- **아트 검수 강화([artistic-review.md](references/artistic-review.md))**: 최종본은 표시 없는 전체 클레이를 먼저 독립적으로 읽은 뒤 레퍼런스와 대조합니다. 조형 개선 여지 점검과 복사본 시험 수정을 통한 가시적 이득 기준을 추가했습니다.
- **자동 가림 분석 및 동일 카메라 분해 검토(`render_views.py --review` · [visual_review.py](scripts/visual_review.py))**: 읽기 전용 스냅샷에서 전체 클레이, 파트 색상 구분, 전경 가림 조각 자동 탐지(`--watch` / `--candidates`), 그룹 임시 숨김(`--lift`)을 수행하고 로컬 `review.html`과 샘플링 기록을 출력합니다.
- **중대 변경 시각적 선택 및 다각도 3안 비교 페이지([choice.md](references/choice.md) · [compare_options.py](scripts/compare_options.py))**: 일반 수정과 중대 변경을 명확히 구분하고, 오프라인 비교 페이지를 A/B/C 3안 및 다각도 개별 확대 영역 지원으로 확장했습니다. 복잡한 캐릭터 헤어 처리 품질도 한층 개선되었습니다.

👉 상세 릴리스 노트: [changelog/v0.4_KO.md](changelog/v0.4_KO.md) ｜ V0.4 결과 비교: [README_KO.md](README_KO.md#결과물-쇼케이스)

---

## [V0.3](changelog/v0.3_KO.md) (2026-12-24)

- **모든 주요 영역으로 기초 헤어 흐름 설계 확장([flow.md](references/flow.md))**: 기초 흐름 계획을 전체 주요 헤어 영역으로 넓혀 측면·정수리·뒷면 등 정면 외 각도의 구조 일관성과 깔끔함을 크게 개선했습니다.
- **머리카락 가닥 조형 도해 및 8종 비교 도감([strand-design.md](references/strand-design.md) · [strand-guide.html](assets/strand-guide.html))**: 비교적 약한 모델이 ‘예쁜 머리카락 가닥이 어떻게 생겼는지 모르는’ 문제를 해결하기 위해 8종의 클레이·컨트롤 메시 도해와 오프라인 인터랙티브 도감을 추가했습니다.
- **단일 가닥 / 부분 조형 실험 및 하이브리드 방식 지원**: 앞머리 한 가닥이나 끝단만 시험 제작할 수 있는 독립 진입점과 직접 배치·스크립트·서피스 툴·수동 조형 혼용 가이드를 추가하고 단축어 `/tref`를 도입했습니다.
- **DeepSeek 실측 개선**: DeepSeek V4.1 Flash-1214(사고 수준 Max)에서 구조 합리성과 재현도가 크게 향상되었으며, 단일 실행 소요 시간도 44분 47초에서 20분 34초로 단축되었습니다.

👉 상세 릴리스 노트 및 V0.2 vs V0.3 비교 이미지(DeepSeek 실측 포함): [changelog/v0.3_KO.md](changelog/v0.3_KO.md)

---

## [V0.2](changelog/v0.2_KO.md) (2026-12-21)

- **제작 전 레퍼런스 시각 분석 및 동적 가닥 분할([visual-analysis.md](references/visual-analysis.md))**: 독립적인 ‘독도 및 영역 분할’ 진입점을 추가하고 3단계 스케일 관찰, T자 가림 판별, ‘조형 유지·계획 수정’ 원칙을 확립했습니다.
- **‘토폴로지 분기’와 ‘시각적 틈새’ 분리 제어**: 능선 분화, 베이스 메시 분기 루프, 레퍼런스 뷰 최초 개구 위치를 분리 제어하며 실루엣·여백에 영향을 주는 잔머리의 단독 메시화를 허용했습니다.
- **핵심 조형 모호성 ‘시각적 선택’ 및 오프라인 비교 도구([choice.md](references/choice.md) · [compare_options.py](scripts/compare_options.py))**: 점선 경로 오버레이와 동일 카메라 클레이 비교 선택, 서드파티 의존성 없는 HTML 비교 뷰어를 추가했습니다.
- **모델 전반의 안정성 향상**: GPT-6.3 Astra, Gemini-4 Neon, Gemini Helium(Extra High) 전반에서 뚜렷한 품질 향상을 달성했습니다.

👉 상세 릴리스 노트 및 V0.1 vs V0.2 모델별 비교 이미지: [changelog/v0.2_KO.md](changelog/v0.2_KO.md)

---

## [V0.1](changelog/v0.1_KO.md) (2026-12-19)

- Tressform Blender Agent Skill 최초 공개. 스타일라이즈드 연속 얇은 면 헤어 제작 및 진단을 위한 **A–G** 전체 워크플로를 확립했습니다.
- 서드파티 의존성 없는 읽기 전용 백그라운드 검사 스크립트를 제공하고 이중 라이선스 구조(Skill 자료는 루트 `LICENSE`, Python 스크립트는 `GPL-3.0-or-later`)를 도입했습니다.

👉 상세 릴리스 노트: [changelog/v0.1_KO.md](changelog/v0.1_KO.md)
