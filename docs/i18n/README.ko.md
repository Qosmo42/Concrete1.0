<div align="center">

<img src="../../icons/icon128.png" width="96" alt="Click Recorder">

# Click Recorder: Auto Clicker

브라우저에서 하는 작업을 녹화하고 다시 재생하세요. 클릭, 입력, 메뉴, 팝업, 페이지 이동까지 내 타이밍 그대로. 무료, 오픈 소스, 개인정보 보호.

[English](../../README.md) · [العربية](README.ar.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Português](README.pt-BR.md) · [Русский](README.ru.md) · [日本語](README.ja.md) · **한국어** · [हिन्दी](README.hi.md) · [বাংলা](README.bn.md) · [Bahasa Indonesia](README.id.md) · [Türkçe](README.tr.md) · [Italiano](README.it.md) · [Tiếng Việt](README.vi.md) · [Polski](README.pl.md) · [Українська](README.uk.md) · [Nederlands](README.nl.md) · [فارسی](README.fa.md) · [اردو](README.ur.md) · [ไทย](README.th.md) · [Kiswahili](README.sw.md)

</div>

<div dir="ltr">

> 번역본입니다. 자세한 내용은 [영어 README](../../README.md)를 참고하세요.

<img src="../hero.png" alt="Click Recorder" width="100%">

## 기능

- 클릭, 더블 클릭, 오른쪽 클릭, 입력, 드롭다운, 페이지 이동을 실제 타이밍으로 녹화합니다.
- 메뉴와 대화 상자가 나타날 때까지 기다리고, 페이지가 바뀌어도 버튼을 텍스트로 찾습니다.
- 새로고침하거나 다른 사이트로 이동한 뒤에도 녹화와 재생이 계속됩니다.
- 페이지에 정지 버튼이 있는 바가 표시되고, 단축키 `Alt+Shift+R`, `Alt+Shift+P`도 쓸 수 있습니다.
- 반복(N번 또는 무한), 속도, 고정 간격, 사람처럼 무작위 타이밍, 카운트다운, 시간 제한.
- 단계 편집기, 이름 있는 프로필, .json 파일 내보내기 / 가져오기.
- **Beta** · 어떤 AI든 녹화를 대신 작성할 수 있고, MCP 서버로 AI 앱이 파일을 직접 만들 수 있습니다.
- 개인정보 보호: 계정 없음, 추적 없음, 네트워크 요청 없음, 비밀번호는 절대 녹화하지 않습니다.
- 사이드 패널에서 열 수 있고, 백그라운드 탭이나 최소화된 창에서도 계속 재생합니다.

## 설치

1. [최신 릴리스](https://github.com/nourddinak/auto-clicker-extension/releases/latest)에서 .zip을 내려받아 압축을 풉니다.
2. `chrome://extensions`를 열고 '개발자 모드'를 켭니다.
3. '압축해제된 확장 프로그램을 로드합니다'를 누르고 폴더를 선택합니다.
4. 사용할 탭을 새로고침합니다.

## 사용 방법

1. **● Record**(또는 `Alt+Shift+R`)를 누르고 작업을 합니다.
2. 페이지 아래쪽 바에서 **■ Stop recording**을 누릅니다.
3. **▶ Play**(또는 `Alt+Shift+P`)를 누릅니다. **■ Stop**이나 Esc로 언제든 멈출 수 있습니다.
4. **Profiles**에 저장해 두면 나중에 다시 쓸 수 있습니다.

## AI에게 녹화 작성 맡기기 (beta)

팝업 → **AI** → **Copy AI instructions**를 복사해 아무 AI에 붙여넣고 할 일을 설명하세요. 답변을 .json 파일로 저장한 뒤 **Profiles**에서 가져오면 됩니다. 개발자는 MCP 서버를 연결할 수도 있습니다: [영어 README](../../README.md#-let-an-ai-write-a-recording-beta) 참고.

## 개인정보

필요한 권한은 `storage` 하나뿐입니다. 어떤 데이터도 브라우저 밖으로 나가지 않습니다.

## 라이선스

MIT © 2026 [nourddinak](https://github.com/nourddinak)

</div>
