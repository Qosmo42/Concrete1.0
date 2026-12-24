# 데이터셋 구성 (`DATA.md`)

- **출처:** `HuggingFaceFW/fineweb-edu`, revision `87f09149ef4734204d70ed1d046ddc9ca3f2b8f9`, `sample/10BT/000_00000.parquet` (라이선스: ODC-BY)
- **원본 SHA-256:** `b1ba7b2ce4cb5ea6ef42dca40263eabb85f37700d01693a68e9b30a31d78e871`
- **분할:** 학습 `525,165` / 검증 `5,363` / 시험 `5,362` 문서. 문서 첫머리의 해시로 분할했으며, 완전히 동일한 중복 문서 `686`개를 제거함.
- **토크나이저:** 학습 데이터 앞 200MB로 구축한 BPE `16,384` 어휘. 바이트 단위 모델은 `tokenizer: byte`.
- **준비 및 실행 경로:** [`prepare.py`](../prepare.py)로 데이터를 준비한 뒤 환경 변수 `ARCHLAB_FROZEN` (기본값 `./frozen`)으로 지정한다.
- **한계:** 첫머리가 다른 유사 문서나 같은 웹사이트의 문서는 분할 사이에 남아 있을 수 있다.
