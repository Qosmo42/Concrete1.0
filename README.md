# Verified SNS

Lean 4.19.0으로 형식 검증한 SNS 상태 모델을 Go HTTP 서버와 SQLite 데이터베이스에서 사용한다.

## 실행

설치된 Go 1.24 이상과 Lean 4.19.0 Windows 도구 체인을 사용한다.

```powershell
.\build.ps1
.\sns.exe
```

빌드 스크립트는 Lean 정리를 검사하고 C 코드로 변환한 뒤 네이티브 엔진을 컴파일한다. Go 서버를 빌드하고 실제 엔진 및 SQLite를 연결하는 통합 테스트를 실행한다.

기본 주소는 http://127.0.0.1:8080 이다. 기본 데이터베이스는 data.db이며 SNS_DB 환경 변수로 경로를 지정할 수 있다. SNS_DATA는 기존 JSON 스냅샷 경로이며 기본값은 data.json이다. 기존 스냅샷 및 명령 저널이 있으면 처음 DB를 생성할 때 Lean에서 검증하여 가져온다. 이미 초기화된 DB는 그 자체를 데이터의 원본으로 사용한다. LEAN_BIN 환경 변수로 Lean 인터프리터 경로를 지정할 수 있다.

## API

| 메서드 | 경로 | 설명 |
|---|---|---|
| POST | /users | 계정 생성, 사용자 ID와 인증 토큰 반환 |
| PUT | /follows/{id} | 팔로우 |
| DELETE | /follows/{id} | 언팔로우 |
| POST | /posts | 게시물 생성 |
| DELETE | /posts/{id} | 작성자가 게시물 삭제 |
| PUT | /posts/{id}/likes | 좋아요 |
| DELETE | /posts/{id}/likes | 좋아요 취소 |
| GET | /feed | 내 게시물 및 팔로우한 사용자의 공개 게시물 |

계정 생성 이후 Authorization 헤더에 Bearer 토큰을 사용한다. 비공개 게시물은 작성자만 열람할 수 있다.

```powershell
$account = Invoke-RestMethod -Method Post http://127.0.0.1:8080/users
$auth = @{ Authorization = "Bearer $($account.token)" }
Invoke-RestMethod -Method Post http://127.0.0.1:8080/posts -Headers $auth -ContentType application/json -Body '{"body":"Hello","privatePost":false}'
Invoke-RestMethod http://127.0.0.1:8080/feed -Headers $auth
```

## 수학적 명세

상태 S = (U, F, P)는 사용자 목록 U, 유향 팔로우 관계 F, 게시물 목록 P로 구성된다.

불변식 I(S)는 다음 조건들의 논리곱이다.

- 사용자 ID, 팔로우 관계, 게시물 ID가 각각 중복되지 않는다.
- 모든 팔로우 관계 (a,b)에 대해 a,b ∈ U 및 a ≠ b이다.
- 모든 게시물 p의 작성자와 좋아요 사용자들은 U에 속한다.
- 동일 게시물의 좋아요 사용자 목록에는 중복이 없다.

Lean의 Invariant는 위 조건들을 명제 형태로 표현한다. VerifiedState는 상태와 불변식에 대한 증명을 포함하는 부분타입이다. 등록, 팔로우, 언팔로우, 게시물 추가·삭제, 좋아요 변경 연산은 각각 증명된 VerifiedState를 생성한다. 증명 객체는 컴파일 과정에서 제거된다.

| 정리 | 의미 |
|---|---|
| valid_invariant / invariant_valid | 기존 Boolean 검사와 수학적 불변식의 동치 |
| addUser_invariant / addEdge_invariant | 등록과 팔로우의 불변식 보존 |
| removeEdge_invariant / removePost_invariant | 관계·게시물 삭제의 불변식 보존 |
| addPost_invariant / updateLikes_invariant | 게시물 추가와 좋아요 변경의 불변식 보존 |
| fastCandidate_preserves_valid / fast_reachable_valid | 승인된 연산과 임의 명령열의 불변식 보존 |
| uniqueHash_eq_unique / fastValid_eq_valid | 해시 집합 기반 검사와 기존 검사의 정확한 동치 |
| fastFeed_eq_feed / fast_feed_private | 최적화한 피드의 정확한 동치 및 비공개 접근 제한 |
| live_current_valid / live_pending_valid | 현재 상태와 저장 대기 상태의 유효성 |
| committed_state_valid / aborted_state_unchanged | 커밋 및 중단에 따른 상태 변화 |

## SQLite

SQLite WAL 모드와 FULL 동기화를 사용한다. DB는 users, tokens, follows, posts, likes, metadata 테이블로 구성된다. UNIQUE, 외래 키, CHECK, 비공개 좋아요 트리거와 삭제 시 좋아요 CASCADE를 사용한다. 사용자 ID·게시물 ID·팔로우·좋아요에 대한 인덱스를 갖고, 게시물 작성자 인덱스도 제공한다.

정상 요청의 순서:

1. Go가 토큰을 확인하고 명령을 Lean의 상주 네이티브 프로세스에 전달한다.
2. Lean이 전제 조건을 검사하고 불변식이 증명된 후보 상태를 준비한다.
3. Go가 해당 명령의 변경 행만 SQLite 트랜잭션으로 기록한다.
4. DB 커밋이 성공한 뒤 Lean 후보 상태를 현재 상태로 승격한다.
5. 실패 시 엔진을 폐기하고 다음 요청에서 DB 상태를 Lean으로 재검증해 복원한다.

재시작 시 SQLite 데이터를 읽어 해시 기반 검사로 검증한다. 기존 스냅샷과 저널은 최초 초기화 때 트랜잭션으로 가져온다.

## 성능 및 검증 범위

기존 전체 상태 검사는 최악의 경우 이차 시간이었다. 현재 시작 시 검사는 해시 집합이 일반적으로 상수 시간 접근을 제공한다는 가정 아래 평균 선형이며, 정상 요청에서는 전체 검사나 전체 상태의 JSON 직렬화를 하지 않는다. 피드는 팔로우한 작성자 집합을 해시 집합으로 계산해 평균 O(U + F + P) 시간에 생성한다. 목록 기반 Lean 상태이므로 사용자·게시물 검색과 변경은 데이터 규모에 따라 선형 비용을 가질 수 있다. SQLite 쓰기는 변경 행과 인덱스를 갱신한다.

통합 테스트는 실제 native Lean 엔진과 SQLite를 사용하여 인증, 중복 요청, 개인정보 접근 제한, DB 제약 조건, 삭제 연쇄, 트랜잭션 실패 및 재시작 복구를 검증한다. 실제 Lean 현재 상태와 DB에서 읽은 상태의 일치성도 비교한다. 형식 증명의 범위는 Lean 상태 전이 및 최적화 알고리즘이며 Go, SQL 구현 및 SQLite 내부에 대한 완전한 형식 검증은 포함하지 않는다. 현재 서버는 단일 프로세스에서 요청을 직렬화하며 DB를 외부에서 동시에 변경하지 않는 구성을 전제로 한다.

## 실측 벤치마크

Intel Core i5-10210U, RAM 8GB, Windows의 로컬 HTTP 서버에서 기존 형식의 스냅샷을 SQLite로 가져온 뒤 측정했다. 사용자, 팔로우, 게시물 각 N개, 게시물 본문 100바이트, 피드에는 두 건이 반환되는 합성 데이터다. 좋아요 추가와 취소를 번갈아 실행했으며 모든 쓰기는 FULL 동기화 트랜잭션이다.

| N | 피드 평균 | 좋아요·취소 평균 | 피드 순차 RPS | 쓰기 순차 RPS |
|---|---:|---:|---:|---:|
| 100 | 0.65 ms | 6.20 ms | 1,539 | 161 |
| 1,000 | 0.51 ms | 6.16 ms | 1,968 | 162 |
| 10,000 | 1.08 ms | 5.96 ms | 925 | 168 |
| 50,000 | 1.92 ms | 10.90 ms | 520 | 92 |

N=1,000에서 8개 클라이언트로 동시 피드 요청을 보내면 2,952 RPS, p95 3.87 ms였다. 최초 구현에서 같은 N=1,000 데이터의 피드 평균은 999.24 ms, 좋아요 평균은 1,342.22 ms였다. 이 결과는 작은 응답 크기의 로컬 합성 부하이며 실제 서비스에서 대규모 응답, 더 많은 동시 요청 및 다양한 팔로우 분포를 추가로 측정해야 한다.

## 추가 최적화: 검증된 피드 캐시와 멱등 요청

Lean의 Mutation 타입은 변경 여부와 변경 없는 전이의 상태 동일성 증명을 포함한다. 중복 팔로우, 중복 좋아요, 이미 취소된 관계 및 좋아요 취소는 데이터 상태가 바뀌지 않으므로 SQLite 쓰기와 엔진 커밋을 생략한다.

피드 응답은 인증된 사용자 ID별로 캐시되며 4,096개 항목, 총 JSON 응답 크기 16 MiB, 단일 응답 1 MiB로 제한한다. 캐시 적중은 공유 읽기 잠금만 사용하며 Lean 프로세스나 DB에 접근하지 않는다. 변경된 게시물의 ID에서 해당 피드를 보유한 사용자만 역인덱스로 찾고, 팔로우 변경은 당사자, 새 공개 게시물은 작성자와 팔로워의 캐시만 제거한다. 비공개 게시물 신규 작성은 작성자만 제거한다. 오류 복구 시에는 모든 캐시를 제거한다.

Lean에서 cached_feed_private, cached_feed_survives_noop, feed_addUser_existing, feed_addEdge_other, feed_removeEdge_other, feed_addPost_private_other, feed_addPost_unfollowed, feed_removePost_unseen, feed_updateLikes_unseen 정리를 증명했다. Go 캐시 및 DB 프로젝션의 구현 일치성은 통합 테스트에서 확인한다.

동일한 합성 데이터에서 피드 두 건을 반환하는 HTTP 요청을 측정했다.

| N | 캐시 적중 평균 | 캐시 미스 평균 | 실제 좋아요 변경 평균 | 중복 좋아요 평균 | 8개 동시 클라이언트 피드 RPS |
|---|---:|---:|---:|---:|---:|
| 1,000 | 0.255 ms | 0.546 ms | 4.086 ms | 0.325 ms | 5,296 |
| 10,000 | 0.220 ms | 0.689 ms | 4.068 ms | 0.233 ms | 6,437 |
| 50,000 | 0.196 ms | 2.575 ms | 7.805 ms | 0.423 ms | 5,671 |

50,000개 데이터에서 해당 피드와 무관한 좋아요 쓰기 직후의 캐시 조회는 평균 0.303 ms였다. 캐시 미스는 여전히 목록을 순회하며, DB의 실제 변경은 FULL 동기화 트랜잭션을 유지한다.

## 웹 GUI · 결

Go 실행 파일에 웹 GUI를 포함했다. 서버 실행 후 브라우저에서 http://127.0.0.1:8080 을 연다. 새 계정 만들기, 기존 인증 토큰 로그인, 계정 전환, 공개 및 비공개 게시물 작성, 삭제, 좋아요·취소, ID를 통한 팔로우·해제, 개인 피드 및 계정 정보 열람을 지원한다. 인증 토큰은 로컬 브라우저의 저장된 계정 기능에 사용하며 계정 관리에서 제거할 수 있다.

- web/index.html — HTML 레이아웃
- web/src/app.ts — TypeScript 클라이언트 및 API 연결
- web/src/styles.scss — 반응형 SCSS 디자인
- web/dist/app.js, web/dist/styles.css — 컴파일된 JavaScript와 CSS (Go 실행 파일에 포함)
- GET /me — 인증된 사용자 ID 및 팔로잉 목록
- GET /health — 서버 준비 상태

프런트엔드는 Node.js 및 npm이 필요하다. 최초 빌드 시 build.ps1이 npm 의존성을 설치하고 TypeScript와 SCSS를 컴파일한다. 프런트엔드만 변경한 경우 다음 명령으로 다시 빌드할 수 있다.

```powershell
npm --prefix web ci
npm --prefix web run build
go build -o sns.exe .
```

Chrome이 설치된 환경에서 npm --prefix web run test:ui 로 실제 브라우저 통합 테스트를 실행할 수 있다. 테스트는 별도 임시 SQLite DB와 운영체제가 할당한 로컬 포트를 사용한다. SNS_PORT 환경 변수로 기본 8080 포트를 바꿀 수 있다.

## SQL 인젝션 방어

SQLite에 전달하는 모든 SQL 문장은 Go 소스의 고정 문자열로 작성하고, HTTP 입력과 게시물 내용을 별도의 바인딩 인수로 전달한다. 사용자 입력을 SQL 문장에 연결하지 않는다. 데이터베이스 연결은 내부 필드로 유지하며 API 계층에는 사용자 입력으로 SQL을 직접 실행하는 기능을 제공하지 않는다.

서버는 숫자 ID를 ASCII 10진수 및 53비트 범위로 제한하고, 발급된 토큰의 64자리 소문자 16진수 형식만 인증 헤더로 허용한다. SQLite의 trusted_schema 설정도 비활성화한다. JSON 응답에는 no-store 및 nosniff 헤더가 포함된다. GUI 검색은 이미 인증된 피드의 문자열을 검색하고 게시물 내용은 textContent로 출력한다.

`TestSQLStatementsAreStatic`은 애플리케이션의 Go 소스에서 Exec, Query, QueryRow, Prepare 계열 호출의 SQL 인수가 문자열 리터럴 또는 문자열 상수인지를 검사한다. `TestSQLInjectionResistance`는 임시 SQLite DB에서 SQL 형태의 본문과 잘못된 ID, 인증 토큰, 권한 위반 요청을 검증한다. 본문 원문 보존, 기존 데이터 보존, 비공개 게시물 접근 제한, SQLite 무결성 및 외래 키 검사와 Lean 상태 일치를 확인하며 브라우저 테스트도 검색과 HTML 문자의 텍스트 렌더링을 확인한다.

참고: https://go.dev/doc/database/sql-injection · https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet

## 저수준 Rust HTTP 게이트웨이

Rust 표준 라이브러리의 TcpListener와 TcpStream을 사용한다. rust-http/src/main.rs 는 HTTP/1.1 요청 라인, 헤더, Content-Length를 직접 파싱하고 제한된 길이의 본문을 기존 Go 서버로 전달한다. rust-http/src/scan.rs는 rust-http/asm/http_x86_64.asm의 NASM 함수들을 호출한다. CRLF CRLF 경계 검색, 헤더 값 검사, Content-Length의 범위 제한 숫자 파싱을 구현했다. Windows/Linux x86-64 대상에서는 NASM이 필요하며 CPU 검사를 통과할 때 AVX2, 그 외 x86-64에서는 SSE2를 사용한다. 다른 대상에서는 Rust 구현을 사용한다.

중복 Content-Length, Transfer-Encoding, 불명확한 프레이밍, 외부 Host 및 Origin, 과대 헤더, 과대 본문을 거부한다. Go 백엔드와의 연결은 요청마다 Connection: close를 사용하고 동시 연결은 64개로 제한한다. 테스트에서 헤더 경계 전수 검사와 실제 브라우저 로그인 및 게시물 작성이 통과했다.

기본 실행 주소는 http://127.0.0.1:8081 이며 SNS_GATEWAY_PORT 환경 변수로 바꿀 수 있다. SNS_PORT는 연결할 Go HTTP 포트(기본 8080)다. Rust 계층은 HTTP/1.1 게이트웨이이며 양자내성 HTTPS는 Go TLS 구현이 담당한다.

두 터미널에서 다음 실행 파일을 실행한다.

```powershell
.\sns.exe
.\gyeol-http.exe
```

## 양자내성 통신과 서명

Go 1.26.1의 crypto/tls를 이용한 HTTPS 서버는 기본 https://127.0.0.1:8443 에서 동작하고 TLS 1.3의 X25519MLKEM768 하이브리드 키 교환만 허용한다. SNS_TLS_PORT로 포트를 변경할 수 있다. 실제 협상된 CurveID를 검사하고 일반 X25519만 지원하는 클라이언트가 연결에 실패하는 것을 테스트한다.

서버는 data.db.tls.pem 에 로컬 TLS 인증서 및 개인키를 생성하고, 공개 인증서는 data.db.tls.crt 로 내보낸다. 브라우저에서 이 HTTPS 주소를 사용하려면 해당 로컬 인증서를 신뢰하도록 설정해야 한다. 운영체제 신뢰 저장소는 변경하지 않는다. TLS 인증서 서명은 ECDSA이며 TLS의 키 교환은 ML-KEM 하이브리드다.

게시물의 ID, 작성자 ID, 공개 여부, 본문을 UTF-8과 Base64 기반의 고정된 직렬화 규칙에 따라 구성하고 서버의 ML-DSA-65 키로 서명한다. data.db.mldsa.seed 에 지속적인 서버 서명 키가 저장된다. GET /crypto 는 공개 키와 지문 및 실제 TLS 협상 상태를 반환한다. GET /posts/{id}/signature 는 현재 사용자의 피드에 포함되는 게시물에 대한 서버 서명을 반환한다. 사용자의 개인 서명과 변경 가능한 좋아요 수는 서명 대상에서 제외된다.

GUI의 서명 확인 버튼은 @noble/post-quantum의 ML-DSA-65로 서명을 브라우저에서 직접 검증한다. 공개키 SHA-256 지문을 브라우저에 처음 기록하고 변경 시 검증을 중단한다. Go 테스트에서 내용을 변경한 서명의 검증 실패와 비공개 게시물 서명 접근 제한을 확인한다.

참고: https://csrc.nist.gov/pubs/fips/203/final · https://csrc.nist.gov/pubs/fips/204/final · https://pkg.go.dev/crypto/tls

## 추가 웹 및 계정 보안

루프백 Host 및 Origin 검사와 브라우저 Fetch Metadata 검사, 전역 보안 헤더를 적용한다. 계정 생성, 실패한 인증, 토큰 발급·폐기 요청은 각각 제한되며 HTTP 429와 Retry-After로 응답한다. 정상 피드 조회에는 이 제한을 적용하지 않는다.

토큰 갱신은 서버에서 새 랜덤 토큰을 발급하고 브라우저가 새 토큰을 저장한 뒤 이전 토큰을 폐기한다. DB에 저장되는 값은 SHA-256 해시이며 새 토큰 저장이 실패하면 이전 토큰은 계속 사용할 수 있다. 해당 계정의 다른 토큰 폐기는 명시적인 계정 관리 버튼으로 실행된다. Lean의 CredentialInvariant와 revoke 관련 정리로 토큰의 사용자 참조 무결성, 해시 유일성 및 다른 계정의 토큰 보존 조건을 증명했다.

브라우저 통합 테스트는 임시 DB에서 계정 갱신과 이전 토큰 차단, ML-DSA 서명 검증, 하이브리드 TLS 접속, Rust HTTP 프록시를 통한 GUI 사용까지 확인한다.


## NASM HTTP 파싱 백엔드

rust-http/asm/http_x86_64.asm은 독립적인 x86-64 오브젝트 파일로 어셈블되고 Cargo의 build.rs가 Rust 실행 파일에 링크한다. Windows x64 및 Linux System V 호출 규약을 지원하며, AVX2는 실행 시 CPU와 운영체제의 지원이 확인된 경우에만 사용한다.

| 함수 | 역할 |
|---|---|
| gyeol_http_header_end | SSE2 16개 후보 위치 병렬 경계 검색 |
| gyeol_http_header_end_avx2 | AVX2 32개 후보 위치 병렬 경계 검색 |
| gyeol_http_valid_value | SSE2 16바이트 HTTP 헤더 값 검사 |
| gyeol_http_valid_value_avx2 | AVX2 32바이트 HTTP 헤더 값 검사 |
| gyeol_http_decimal | 64비트 정수 오버플로 및 허용 범위 검사 |

경계 검색은 SSE2에서 최소 19바이트, AVX2에서 최소 35바이트의 입력이 남은 경우에만 벡터 로드한다. 끝부분은 범위를 확인하면서 처리한다. Content-Length는 중복 및 잘못된 문법을 거부하고 16KiB 범위를 초과하면 HTTP 413으로 처리한다. 어셈블리의 결과를 Rust 참조 구현과 비교하는 테스트, Windows 보호 메모리 페이지 검사, 실제 HTTP 파서 경유 검사를 포함한다. Lean의 8개 추가 정리는 벡터/스칼라 메모리 접근 범위와 정수 범위의 수학적 조건을 증명한다. 기계어 구현 자체의 형식 검증은 별도 범위다.

### 직접 호출 마이크로벤치마크

i5-10210U Windows, release 빌드, 헤더 끝이 버퍼 끝에 있는 데이터 각 20,000회 검사.

| 작업 | 크기 | NASM 자동 선택 | Rust 참조 구현 |
|---|---:|---:|---:|
| 헤더 경계 | 1KiB | 79.65 ns | 784.54 ns |
| 헤더 경계 | 32KiB | 1.636 µs | 23.932 µs |
| 헤더 값 검사 | 1KiB | 62.31 ns | 1.221 µs |
| 헤더 값 검사 | 32KiB | 1.341 µs | 32.648 µs |

32KiB 경계 검사에서 각각 SSE2 직접 호출은 3.518 µs, AVX2 직접 호출은 1.568 µs였다. 이는 HTTP 요청 전체 처리량과 별개의 바이트 처리 벤치마크다.

```powershell
cargo test --manifest-path rust-http/Cargo.toml
cargo test --release --manifest-path rust-http/Cargo.toml benchmark_primitives -- --ignored --nocapture
cargo build --release --manifest-path rust-http/Cargo.toml
```
