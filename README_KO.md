![Tressform](docs/banner.webp)

# Tressform

[简体中文](README.md) | [English](README_EN.md) | [日本語](README_JA.md) | 한국어 · [변경 이력 / Changelog](CHANGELOG_KO.md)

> **안내**: 제작자가 한국어를 하지 못해 한국어 README는 전적으로 AI 번역으로 작성되었습니다. 다소 어색하거나 부자연스러운 표현이 있더라도 너그럽게 양해 부탁드립니다. 혹시 한국어 README를 더 자연스럽게 다듬어 주실 분이 계시다면 정말 감사하겠습니다! 도움을 주실 의향이 있다면 언제든 **Issue**로 알려주시거나, 바로 **PR**을 올려주셔도 좋습니다.

Tressform은 단일 뷰 또는 멀티 뷰 레퍼런스를 바탕으로 **Blender**에서 **스타일라이즈드 연속 얇은 면(Thin-Sheet) 헤어**를 분석·제작·이어서 작업·부분 수정·읽기 전용 리뷰할 수 있는 Agent Skill입니다. 전체 헤어뿐만 아니라 부분 조형이나 단일 머리카락 가닥 실험도 지원하며, 대화에서는 `/tref` 단축어로도 호출할 수 있습니다. 멀티 뷰 일관성은 아직 개선 중이므로 현재는 단일 뷰 레퍼런스를 권장합니다.

- **접근 방식**: 시각적 두께가 없는 단일 레이어 오픈 쿼드(사각 폴리곤) 시트로 조형하며, 편집 가능한 컨트롤 메시와 미적용 상태의 Subdivision Surface 모디파이어를 유지합니다. 실루엣이나 여백에 영향을 주는 잔머리는 별도 메시로 제작하고, 순수한 표면 결이나 명암은 텍스처에 맡깁니다.
- **핵심 기능**: 레퍼런스에 보이는 특징 유지, 보이지 않는 영역(측면·뒷면 등)의 자율 디자인, 연속된 넓은 면과 동일 평면 분기 조형, 다각도 시각 검토를 통한 가림·연결 검증, 그리고 편집 가능한 `.blend` 프로젝트 납품.
- **적합하지 않은 용도**: 사실적인 파티클 헤어 또는 Hair Curves 그루밍.

**빠른 이동**: [V0.4 업데이트 내용](#v04-업데이트-내용) · [V0.4 결과 비교](#결과물-쇼케이스) · [V0.1 초기 대표 사례](#대표-사례-쇼케이스-v01) · [추천 모델](#추천-모델-및-사고-수준) · [모델링 워크플로](#모델링-워크플로-ag) · [설치 방법](#실행-환경-및-설치) · [저장소 구조](#저장소-구조) · [라이선스](#라이선스-안내) · [변경 이력](CHANGELOG_KO.md)

---

## V0.4 업데이트 내용

이번 **V0.4**에서는 **검토 단계(다각도 시각 검토 및 가림 분석)**와 **아트 검수 기준**을 집중적으로 강화했으며, 구조가 복잡한 다층 캐릭터 헤어 처리 품질도 한층 끌어올렸습니다(이전 버전 업데이트 기록, V0.2 → V0.3 비교 및 DeepSeek 실측은 모두 [CHANGELOG_KO.md](CHANGELOG_KO.md)에 아카이브되어 있습니다):

- **3단계 다각도 시각 검토 및 자율 재작업([visual-review.md](references/visual-review.md))**: **기초 형태(B–C), 가닥 결합 후(C–D), 최종본(F)** 세 시점에 필수 시각 검토를 도입했습니다. 기술 검사를 통과했더라도 주종 관계가 흐리거나 흐름이 끊기거나 불필요한 겹침·틈새가 보이면, Agent가 원인에 따라 수정·재분할·중복 레이어 병합·부분 재구축을 자율적으로 선택하고 전체 레이어를 복구한 뒤 동일 카메라 및 인접 각도로 재촬영해 검증합니다.
- **아트 검수 강화([artistic-review.md](references/artistic-review.md))**: 초안에 대한 선입견을 피하기 위해 **‘표시 없는 전체 클레이를 먼저 독립적으로 읽은 뒤, 레퍼런스 및 통과된 본체와 대조’**하는 절차를 확립했습니다. 실루엣이 맞고 이음새가 깔끔하더라도 흐름과 계층에 더 나은 표현 여지가 있는지 살피는 **조형 개선 여지 점검**과, 복사본에서 시험 수정 후 목표 감상 크기로 전후 전체 레이어를 나란히 비교하는 **가시적 순이득 기준**을 추가했습니다.
- **자동 가림 분석 및 동일 카메라 분해 검토(`render_views.py --review` · [visual_review.py](scripts/visual_review.py))**: 읽기 전용 씬 스냅샷에서 표시 없는 전체 클레이, 파트 색상 구분, 전경 가림 조각 자동 탐지(`--watch` / `--candidates`), 그룹 임시 숨김(`--lift`)을 한 번에 출력하며 로컬 인터랙티브 검토 페이지 `review.html`과 `review.json` 샘플링 기록을 생성합니다.
- **중대 변경 시각적 선택 및 다각도 3안 비교 페이지 업그레이드([choice.md](references/choice.md) · [compare_options.py](scripts/compare_options.py))**: 일반 수정(자율 처리)과 중대 변경(기존 주요 형태·상징 실루엣·주 흐름·레이어 순서를 바꾸거나 다른 핵심 특징을 희생하는 경우 원본 A를 유지하고 복사본에서 B를 시험 제작해 전후 전체 뷰와 대가가 드러나는 인접 각도를 보여준 뒤 사용자 결정 대기)을 명확히 구분했습니다. 오프라인 비교 도구는 **A/B 또는 A/B/C 3안**과 **다각도 개별 동기화 확대 영역**을 지원합니다.
- **복잡한 캐릭터 헤어 처리 최적화**: 《명조》의 구조가 복잡한 두 캐릭터 헤어(시그리카, 신)를 시범 사례로 비교했을 때, V0.4에서 디테일, 머리카락 흐름의 합리성, 뒷면 및 장식 연결 완성도가 뚜렷하게 향상되었습니다.

> **이전 버전 안내**: 참고로 각 버전의 Skill Zip 패키지를 모두 [Releases](https://github.com/Lynays/tressform/releases)에 올려둘 예정이니, 특정 업데이트가 오히려 역체감(너프)이 난다고 느껴지면 언제든 이전 버전을 내려받아 쓰셔도 됩니다.

---

## 결과물 쇼케이스

아래 사례는 모두 본 Skill을 통해 Blender에서 프로시저럴하게 생성한 결과물이며, **V0.3 vs V0.4 업데이트 비교(《명조》 시그리카, 《명조》 신 및 이전 고난도 업스타일)**, **Tressform vs 3D 확산 모델 비교**, **고양이 귀 트윈 번 롱헤어(토폴로지 포함)**, **레이어드 웨이브 롱헤어**, **레이어드 숏컷**, **하이 포니테일(단일 뷰 vs 멀티 뷰)**을 담고 있습니다(V0.2 → V0.3 비교 및 DeepSeek 실측은 [changelog/v0.3_KO.md](changelog/v0.3_KO.md), V0.1 → V0.2 비교는 [changelog/v0.2_KO.md](changelog/v0.2_KO.md)에 아카이브되어 있습니다):

### 1. V0.4 업데이트 비교: V0.3 vs V0.4

*아래 비교는 모두 **GPT-6.3 Astra (High)** 로 생성 ｜ 순수 클레이 6뷰(왼쪽: V0.3 / 오른쪽: V0.4)*

#### ① 《명조》 시그리카 (Sigrika) · 더블 버블 브레이드 & 두건 복합 헤어

| V0.3 (GPT-6.3 Astra High) | V0.4 (GPT-6.3 Astra High) |
| :---: | :---: |
| ![시그리카 - V0.3 클레이](docs/showcase/sigrika-astra-v3-clay.jpg) | ![시그리카 - V0.4 클레이](docs/showcase/sigrika-astra-v4-clay.jpg) |

- **평가**: 이 비교는 **V0.4의 완승**입니다. V0.3은 뒷면 한가운데가 매끈하고 딱딱한 판자 껍데기처럼 보이고 두건 끝단도 경직된 겹판 느낌이 강하며, 심지어 두건이 끝까지 완성되지 않아 뒤쪽이 한 군데 비어 있습니다. V0.4에서는 자연스럽게 밀착되는 프릴 두건으로 살아났고, 뒷면 역시 두건 아래에서 자연스럽게 흘러내리는 다층 웨이브 장발과 흩날리는 잔머리로 바뀌어 디테일과 흐름 모두 훨씬 합리적입니다. 유일하게 아쉬운 점은 땋은 머리 표현이 V0.3 쪽이 조금 더 또렷하다는 것인데, 전체 헤어 조형과 뒷면 완성도 면에서는 V0.4 쪽이 한 수 위입니다.

#### ② 《명조》 신 (Hsin) · 여우귀 트윈 번 롱헤어

| V0.3 (GPT-6.3 Astra High) | V0.4 (GPT-6.3 Astra High) |
| :---: | :---: |
| ![신 - V0.3 클레이](docs/showcase/hsin-astra-v3-clay.jpg) | ![신 - V0.4 클레이](docs/showcase/hsin-astra-v4-clay.jpg) |

- **평가**: 이쪽도 **V0.4의 안정적인 승리**입니다. 정면만 보면 두 버전 다 사실 별 차이가 없지만, 측면과 뒷면으로 돌리는 순간 격차가 확연합니다. V0.3은 뒤통수가 매끈한 둥근 구에 가깝고 번 아래로 내려오는 머리카락도 넓적한 리본 띠처럼 보입니다. V0.4는 뒤통수에 뚜렷한 가닥 분할과 모아지는 흐름이 생겼고, 양쪽 번의 감김 볼륨과 입체감이 훨씬 풍부해졌으며 내려오는 웨이브, 옆얼굴 잔머리, 여우귀 털뭉치 윤곽도 더 또렷하고 자연스럽습니다.

#### ③ 고난도 업스타일 비교 (동일 단일 뷰 레퍼런스)

| V0.3 (GPT-6.3 Astra High) | V0.4 (GPT-6.3 Astra High) |
| :---: | :---: |
| ![고난도 업스타일 - V0.3 클레이](docs/showcase/updo-hair-astra-v3-retest-clay.jpg) | ![고난도 업스타일 - V0.4 클레이](docs/showcase/updo-hair-astra-v4-clay.jpg) |

- **평가**: 먼저 왜 예전 V0.3 결과물로 바로 비교하지 않았는지부터 말씀드리자면… 제 6.3 Astra가 뭔가 너프 먹은 것 같은 느낌이라, 똑같은 V0.3 Skill에 똑같은 레퍼런스를 넣어도 도저히 [예전 V0.3 Changelog 때처럼](changelog/v0.3_KO.md#updo-comparison) 안 나오더라고요 😭. 그래서 공평하게 비교하려고 이 헤어에서 V0.3과 V0.4 모두 똑같은 레퍼런스·똑같은 프롬프트로 각각 3번씩 돌린 뒤, GPT에게 순서를 섞어 달라고 해서 블라인드 테스트로 각 버전의 베스트 1개씩을 골랐습니다. 이제 본론으로 돌아가면, 정면과 사선 뷰의 첫인상 임팩트만 놓고 보면 V0.3 쪽 가닥의 역동성이 꽤 화려하고 일러스트적인 힘이 느껴집니다. 하지만 자세히 들여다보면 V0.3은 뒷면 가닥 사이사이에 눈에 띄는 검은 틈이 여러 줄 벌어져 있고 측면 겹침도 다소 번잡해 번(쪽머리) 윤곽이 묻히는 편입니다. 반면 V0.4는 훨씬 절제되고 실무 파이프라인에 바로 넣을 만한 깔끔한 애셋에 가깝습니다. 뒷면의 검은 틈이 말끔히 사라지고 매끄러운 연속 넓은 면으로 정리되었으며 오른쪽 번의 가독성도 훨씬 선명합니다. 다만 그 대가로 정면의 화려한 기세는 V0.3보다 약간 차분해졌고, 사선 정수리 쪽의 가는 고리 몇 가닥은 살짝 경직된 느낌이 남았습니다.

---

## 대표 사례 쇼케이스 (V0.1)

### 2. 사이드 브레이드 로우 번: Tressform vs 3D 확산 모델 (동일 레퍼런스 상세 비교)
*입력: 동일한 단일 정면 뷰 레퍼런스 ｜ Tressform 모델: GPT-6.3 Astra (High / XHigh)*

| 레퍼런스 (단일 정면 뷰) |
| :---: |
| ![사이드 브레이드 로우 번 - 레퍼런스](docs/showcase/braided-side-bun-ref.png) |

| Tressform · 텍스처 버전 (GPT-6.3 Astra High / XHigh) | Tressform · 클레이 6뷰 |
| :---: | :---: |
| ![Tressform 사이드 브레이드 로우 번 - 텍스처](docs/showcase/braided-side-bun-astra.jpg) | ![Tressform 사이드 브레이드 로우 번 - 클레이](docs/showcase/braided-side-bun-astra-clay.jpg) |
| **3D 확산 모델 · GPT-6.3 Astra 리텍스처** | **3D 확산 모델 · 클레이 6뷰** |
| ![확산 모델 사이드 브레이드 로우 번 - Astra 리텍스처](docs/showcase/braided-side-bun-diffusion-retextured.jpg) | ![확산 모델 사이드 브레이드 로우 번 - 클레이](docs/showcase/braided-side-bun-diffusion-clay.jpg) |

**비교 핵심 포인트**:
- **폴리곤 수와 토폴로지 효율**: 이 예시에서 Tressform이 만든 헤어는 단 **4,280개의 쿼드(사각면)**인 반면, 3D 확산 모델이 생성한 메시는 **약 500만 개의 삼각면**에 달해 데이터 규모 차이가 수백 배 이상입니다.
- **구조 및 레이어 명확성**: Tressform 클레이는 깔끔한 오픈 얇은 면 계층을 유지하며 뒷면 감싸기 흐름, 사이드 땋은 머리, 로우 번, 리본의 경계가 분명합니다. 반면 확산 모델 클레이는 뒷면과 측면 가닥이 하나의 덩어리로 뭉쳐 있으며 번과 잔머리 부근에 찌그러짐·관통·지저분한 조각이 드러납니다.
- **텍스처 제거 후 조형 완성도**: GPT-6.3 Astra로 확산 모델의 텍스처를 다시 그려 정면 인상을 개선하더라도 클레이 모드나 측면/뒷면으로 돌리면 베이스 메시의 뭉침과 울퉁불퉁함이 그대로 드러납니다. Tressform은 텍스처를 끈 순수 클레이 상태에서도 실루엣과 흐름이 또렷하게 성립합니다.
- **편집성과 후속 파이프라인**: Tressform은 연속 쿼드 컨트롤 메시와 미적용 서브디비전으로 납품되어 실루엣 미세 조정·흐름 정렬 UV 전개·리깅에 바로 활용할 수 있지만, 고밀도 확산 메시는 국부 수정이나 레이어별 깔끔한 리깅이 어렵습니다.

### 3. 고양이 귀 트윈 번 롱헤어 (텍스처 / 클레이 / 토폴로지)
*입력: 단일 정면 뷰 레퍼런스*

| 텍스처 버전 (4뷰) | 클레이 (4뷰) |
| :---: | :---: |
| ![고양이 귀 트윈 번 롱헤어 - 텍스처](docs/showcase/cat-ear-long-hair-textured.jpg) | ![고양이 귀 트윈 번 롱헤어 - 클레이](docs/showcase/cat-ear-long-hair-clay.jpg) |

**토폴로지 표시 (연속 오픈 쿼드 시트와 깔끔한 동일 평면 분기)**:

![고양이 귀 트윈 번 롱헤어 - 토폴로지](docs/showcase/cat-ear-long-hair-topology.jpg)

### 4. 레이어드 웨이브 롱헤어
*입력: 단일 정면 뷰 레퍼런스 ｜ 모델: GPT-6.3 Astra (High / XHigh)*

| 레퍼런스 (단일 정면 뷰) | 결과물 (GPT-6.3 Astra High / XHigh) |
| :---: | :---: |
| ![레이어드 웨이브 롱헤어 - 레퍼런스](docs/showcase/long-wavy-hair-ref.jpg) | ![레이어드 웨이브 롱헤어](docs/showcase/long-wavy-hair-astra.jpg) |

### 5. 레이어드 숏컷 (모델 비교)

| 레퍼런스 (단일 정면 뷰) | GPT-6.2 Sol (High) · 단일 정면 뷰 | GPT-6.3 Astra (High / XHigh) · 단일 정면 뷰 |
| :---: | :---: | :---: |
| ![레이어드 숏컷 - 레퍼런스](docs/showcase/short-hair-ref.png) | ![레이어드 숏컷 - GPT-6.2 Sol](docs/showcase/short-hair-sol.jpg) | ![레이어드 숏컷 - GPT-6.3 Astra](docs/showcase/short-hair-astra.jpg) |

### 6. 하이 포니테일 (단일 뷰 vs 멀티 뷰 비교)

> **참고**: 현재 버전에서는 **멀티 뷰 레퍼런스** 최적화가 아직 진행 중이며, 향후 업데이트에서 멀티 뷰 일관성과 제약 흐름을 중점적으로 개선할 예정입니다.

| 단일 정면 뷰 제작 (GPT-6.3 Astra High / XHigh) | 멀티 뷰 레퍼런스 제작 (최적화 진행 중) |
| :---: | :---: |
| ![하이 포니테일 - 단일 뷰](docs/showcase/ponytail-single-view-astra.jpg) | ![하이 포니테일 - 멀티 뷰](docs/showcase/ponytail-multi-view.png) |

---

## 추천 모델 및 사고 수준

- **메인 추천**: **GPT-6.3 Astra** 또는 **GPT-6.2 Sol**, 사고 수준 **High 이상**.
  - **간단한 헤어스타일**(일반 레이어드 숏컷 등): **GPT-6.2 Sol (High)**로도 클레이 모델까지 안정적으로 완성할 수 있으며, 더 높은 품질의 텍스처가 필요하면 **GPT-6.3 Astra**로 리텍스처하는 것을 권장합니다.
  - **복잡한 헤어스타일**(땋은 머리, 장식·다층 구조 캐릭터 헤어, 복잡한 올림머리, 사이드 번, 하이 포니테일 등): 원화 디테일 재현, 미노출 각도 공간 보완, 다회 수정 안정성이 가장 뛰어난 **GPT-6.3 Astra (High / XHigh)**를 권장합니다.
- **Gemini 시리즈 (V0.2부터 실측 검증 완료)**:
  - **Gemini-4 Neon**: 복잡한 사이드 브레이드 단일 뷰 레퍼런스에서도 안정적으로 레이어 분리와 동일 평면 분기를 구현할 수 있습니다. 땋은 머리처럼 교차가 빈번한 구간은 교차 순서와 관통 여부를 한 번 더 점검하는 것을 권장합니다(V0.1 → V0.2 비교는 [changelog/v0.2_KO.md](changelog/v0.2_KO.md) 참고).
  - **Gemini Helium (Extra High)**: 개선된 레퍼런스 분석 및 동적 재조정 흐름 덕분에 비교적 가벼운 모델에서도 전체 볼륨·레이어·뒷면 감싸기를 깔끔하게 마무리할 수 있습니다.
- **DeepSeek 시리즈 (V0.3부터 최적화)**:
  - **DeepSeek V4.1 Flash-1214 (사고 수준 Max)**: V0.3은 V0.2 대비 구조 합리성과 재현도가 크게 개선되어 머리카락 가닥이 한 덩어리로 뭉치는 현상을 줄였습니다. 사이드 브레이드 로우 번 단일 실측에서 소요 시간 **20분 34초**, API 비용 약 **3~4위안**이었습니다(비교 이미지와 소요 시간 스크린샷은 [changelog/v0.3_KO.md](changelog/v0.3_KO.md) 참고; 단일 사례·단일 측정 기준이며 헤어에 따라 시간과 비용이 달라질 수 있습니다). 다만 DeepSeek으로 만든 결과물은 마무리 단계에서 사람이 직접 어느 정도 손봐야 한다고 생각합니다. 본인이 모델링을 할 줄 알고 유료 AI 구독을 하고 있지 않다면, DeepSeek을 써보는 것도 꽤 괜찮은 선택지일 수 있습니다.
- **Claude 시리즈**: 계정 정지가 무서워서 아직 안 써봤습니다.

---

## 모델링 워크플로 (A–G)

**레퍼런스 분석 및 영역 분할**만 수행할 수도 있고, **신규 제작 또는 승인된 재제작**, **단일 가닥 또는 부분 조형 실험**, **이어서 작업**, **국부 수정**, **읽기 전용 리뷰 및 비교**를 선택할 수 있습니다. 전체 제작은 **A–G** 7단계로 진행되며, 기초 형태·결합 후·최종본 세 시점에서 다각도 [시각 검토](references/visual-review.md)를 수행해 수정·재분할·부분 재구축을 결정합니다.

일반적인 수정은 Agent가 자율 처리하며, 핵심 독도 모호성이나 **중대 변경**(기존 주요 형태·상징 실루엣·주 흐름·레이어 순서를 바꾸거나 다른 핵심 특징을 희생하는 경우)은 원본 A를 보존하고 복사본에서 B를 시험 제작한 뒤 [시각적 선택 가이드](references/choice.md)에 따라 전후 전체 뷰와 인접 각도를 제시합니다. [오프라인 비교 도구](scripts/compare_options.py)는 **A/B 또는 A/B/C 3안**, 다각도 레이아웃, 각도별 독립 동기화 확대를 지원하며 Python 3.9+ 표준 라이브러리 또는 Blender 내장 Python만으로 동작합니다.

| 단계 | 핵심 내용 | 참고 문서 |
| :---: | --- | --- |
| **A** | **독도 및 시각적 가닥 분할**: 가닥 양쪽 윤곽을 따라 꺾임과 가림을 추적하고 보이는 특징·추론 연속부·자유 설계 영역 구분 | [plan.md](references/plan.md) · [visual-analysis.md](references/visual-analysis.md) |
| **B** | **볼륨 및 주 헤어 흐름**: 모든 주요 영역의 출발점·꺾임·볼륨·도착점을 러프 형태로 검증하고 재촬영 가능한 기준 카메라 고정 | [envelope.md](references/envelope.md) · [flow.md](references/flow.md) |
| **C** | **메인 와이드 시트**: 양쪽 엣지 기준으로 너비·단면·비틀림·깊이감을 설계해 연속 컨트롤 루프 구축. 감싸기·합류·레이어 전환 구간 전체 경로 추적 | [surface.md](references/surface.md) · [structure.md](references/structure.md) · [strand-design.md](references/strand-design.md) |
| **D** | **내부 조형 및 겹침·분기**: 능선과 겹침을 조정하고 메시 분기 위치와 레퍼런스 뷰 개구 위치를 각각 확인, 결합 후 전체 레이어 가림 검토 수행 | [deformation.md](references/deformation.md) · [layers.md](references/layers.md) · [분기 비교](references/examples.md#overlap) |
| **E** | **기술 검증**: 클레이, 하이라이트 띠, 토폴로지, 관통, 단면 및 의도치 않은 반복/대칭 여부 점검 | [diagnosis.md](references/diagnosis.md) · [repetition.md](references/repetition.md) |
| **F** | **아트 검수**: 표시 없는 전체 클레이를 먼저 독립적으로 읽은 뒤 원화·통과 본체와 대조. 개선 여지를 살피고 가시적 순이득 기준으로 채택 | [artistic-review.md](references/artistic-review.md) · [visual-review.md](references/visual-review.md) |
| **G** | **머티리얼 및 납품**: 중대 변경 승인 기록 확인 후 필요에 따라 흐름 정렬 UV, 텍스처, 솔리드 중립 그레이 설정 및 파일 재오픈 검증 완료 | [delivery.md](references/delivery.md) |

함께 제공되는 백그라운드 검사 스크립트(읽기 전용, 원본 `.blend`를 덮어쓰지 않음)는 직교 멀티 뷰 클레이/실루엣/하이라이트/파트 색상 렌더링, **`--review` 자동 가림 탐지 및 그룹 임시 숨김 검토(`visual_review.py`)**, 컨트롤 엣지 오버레이, 가닥별 교차선 분해 및 단면 SVG 생성을 지원합니다. 자세한 내용은 [evidence.md](references/evidence.md), [visual-review.md](references/visual-review.md), [trace.md](references/trace.md)를 참고하세요.

---

## 실행 환경 및 설치

### 실행 환경
- 로컬에 **Blender** 설치 필요(백그라운드 CLI 모드로 실행).
- **서드파티 Python 패키지 불필요**: 모든 스크립트는 Blender 내장 Python(`bpy`, `bmesh`, `mathutils`, `numpy`)과 표준 라이브러리만 사용합니다.
- **Windows (PowerShell)**, **macOS (zsh)**, **Linux (Bash)** 지원. `blender`가 기본 `PATH`에 없다면 환경 변수 `BLENDER_BIN`에 실행 파일의 절대 경로를 지정하세요.

### 설치 방법

#### 방법 1: Agent에게 자동 설치 맡기기 (추천)

아래 프롬프트를 **Claude Code / Codex / Antigravity (Agy) / Cursor / DSH** 등 사용하는 Agent Harness에 그대로 붙여넣어 설치와 환경 확인을 맡기세요:

```text
Tressform Skill을 설치해 주세요:
1. https://github.com/Lynays/tressform.git 저장소를 현재 Agent 환경의 skills 디렉터리에 `tressform` 폴더명으로 클론해 주세요(`tressform/SKILL.md`와 `references/`, `assets/`, `scripts/`, `agents/`가 모두 유지되도록).
2. 로컬에 Blender가 설치되어 있는지 확인해 주세요(`blender --version` 실행; PATH에 없으면 실행 파일 경로를 찾아 `BLENDER_BIN` 설정 방법을 알려주세요).
3. Skill이 정상 인식되었는지 확인한 뒤 설치 경로와 감지된 Blender 버전을 보고해 주세요.
```

#### 방법 2: Releases에서 경량 Zip 다운로드 (Git 불필요)

[Releases 페이지](https://github.com/Lynays/tressform/releases)에서 원하는 버전의 `tressform-vX.X-skill.zip`(예: 최신 `tressform-v0.4-skill.zip` 또는 이전 버전)을 내려받아 압축을 푼 뒤, 안의 `tressform/` 폴더를 아래의 Agent skills 디렉터리에 그대로 넣으면 바로 사용할 수 있습니다.

#### 방법 3: 수동 클론 설치

사용 중인 Agent의 skills 디렉터리에 `tressform` 폴더명으로 클론합니다:

```bash
# 예시: 공용 Agent Skills 디렉터리에 설치
git clone https://github.com/Lynays/tressform.git ~/.agents/skills/tressform
```

주요 Agent별 전역 Skills 디렉터리 참고:
- **공용 / 크로스 툴**: `~/.agents/skills/tressform`
- **Claude Code**: `~/.claude/skills/tressform`
- **Codex**: `~/.codex/skills/tressform`
- **Antigravity (Agy)**: `~/.gemini/antigravity/skills/tressform`
- **Cursor**: `~/.cursor/skills/tressform`

### 호출 예시

*(대화에서는 `$tressform` 대신 단축어 `/tref`를 사용할 수 있습니다)*

**전체 제작 (추천)**:

```text
$tressform을 사용해 첨부한 레퍼런스 이미지로 편집 가능한 Blender 헤어 모델을 만들어 주세요. 다각도 클레이로 흐름·가림·연결을 확인해 능동적으로 수정하고, 핵심 모호성이나 중대 변경은 이미지 비교로 선택지를 보여준 뒤 재검증하여 .blend 파일을 납품해 주세요.
```

**단일 가닥 / 부분 조형 실험**:

```text
$tressform으로 앞머리 한 가닥만 만들어 주세요. 윗부분은 볼륨감 있게, 아래로 내려오면서 측면으로 뒤집히고 끝단은 바깥쪽을 향하게 해 주세요. 편집 가능한 메시를 유지하고 정면·사선·우측 클레이 렌더를 보여주세요.
```

**제작 전 레퍼런스 분석 및 영역 분할만 수행**:

```text
$tressform을 사용해 먼저 이 레퍼런스 이미지의 가닥 구조, 동일 평면 분기, 독립 레이어 관계를 분석하고 해석이 갈리는 부분을 표시해 주세요. 아직 Blender는 실행하지 마세요.
```

---

## 저장소 구조

```text
tressform/
├── SKILL.md              # Skill 메인 진입점 및 A–G 워크플로 총괄
├── CHANGELOG_KO.md       # 버전별 업데이트 요약 및 이력 인덱스 (ZH / EN / JA / KO 지원)
├── changelog/            # 버전별 상세 릴리스 노트 및 비교 아카이브 (v0.1 / v0.2 / v0.3 / v0.4)
├── agents/openai.yaml    # Agent 표시 이름 및 기본 트리거 프롬프트
├── references/           # 단계별 가이드, 다각도 시각 검토(visual-review.md), 아트 검수, 기초 흐름 및 가닥 조형 도해
├── assets/               # 가닥 조형 8종 비교 도해, 오프라인 도감(strand-guide.html), 진단 도표
├── scripts/              # Blender 모델링, 렌더링, 자동 가림 검토(visual_review.py) 및 다각도 3안 비교 (GPL-3.0-or-later)
├── docs/showcase/        # README 및 Changelog용 결과물·버전 비교 이미지
├── LICENSE               # Skill 자료 사용 라이선스
└── scripts/COPYING       # GNU GPL v3 전문
```

---

## 라이선스 안내

본 저장소는 **이중 라이선스 구조**를 따릅니다:

- **Skill 자료**(`SKILL.md`, `agents/`, `references/`, `assets/`, `docs/`, `changelog/` 및 별도 명기가 없는 원본 콘텐츠): 루트 디렉터리의 [LICENSE](LICENSE)가 적용됩니다(중국어 원문이 기준입니다). 개인 및 스튜디오는 학습, 창작, 외주 및 상업용 작품 납품에 무료로 사용할 수 있으며 결과물 자체에는 제한이 없습니다. Skill 자료 자체의 판매, 타 프로젝트 번들/통합, 또는 제3자 대상 호스팅 서비스 제공은 사전 서면 허가가 필요합니다(GitHub Issues를 통해 메인테이너에게 문의해 주세요).
- **Python 스크립트 및 GPL 코드 예시**(`scripts/` 디렉터리 및 문서 내 `SPDX-License-Identifier: GPL-3.0-or-later`로 표기된 코드 블록): 별도로 **GPL-3.0-or-later**가 적용됩니다. 전문은 [scripts/COPYING](scripts/COPYING)을 확인하세요.
