# exfat-ordered-read

exFAT 볼륨을 raw 장치에서 직접 파싱해서, 파일을 **물리 위치 순서**로 읽어 tar로 내보내는 PoC. 읽기 전용.

| 파일 | 역할 |
|---|---|
| `exfat.py` | 최소 파서: 부트섹터 → FAT → 디렉터리 엔트리(0x85/0xC0/0xC1, NoFatChain, ValidDataLength). GPT/MBR 자동 탐지. 4KiB 정렬 읽기(`/dev/rdiskN` 가능) |
| `extents.py <dev> <path>` | 파일별 `path,size,[(offset,len)]` JSON lines (`--csv` 가능) |
| `ordered_tar.py <dev> <path> > out.tar` | 물리 순서로 읽고, 1MiB 이내 간격은 이어서 최대 8MiB 단위로 읽음. 16MiB 초과 파일은 직접 스트리밍. `._*` 제외. PAX tar (경로·크기·mtime) |
| `hashcmp.py` | tar / stdin / 폴더 / json manifest 해시 비교 |
| `make_testimg.sh` | 조각난 exFAT 테스트 이미지 생성 |
| `bench_real.sh <disk번호> <마운트경로> <폴더>` | 실제 드라이브 벤치 (sudo 필요, 읽기 전용) |

기존 오픈소스: `dissect.fat`은 시작할 때 전체 트리를 한꺼번에 파싱해서 5TB에는 맞지 않음. TSK·exfatprogs는 설치 안 됨 → 자체 파서(약 200줄).

한계: 할당 비트맵 검증은 안 함. 읽기 오류: 작은 파일은 건너뛰고 stderr에 `SKIPPED`, 큰 파일은 해당 청크를 0으로 채우고 `READ ERROR` 기록.

## License

MIT
