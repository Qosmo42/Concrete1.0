"""Build a Chinese Freefall client from the pinned upstream sources."""
import json
import plistlib
import hashlib
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BUILD = ROOT / 'build'
SWIFT = BUILD / 'app'
ORIGINAL = Path('/Applications/Freefall.app')
APP = BUILD / 'Freefall 中文版.app'
VERSION = '0.3.0'
ID = 'io.github.gene9777.freefall.zh'
TEXT = json.loads((ROOT / 'zh-CN.json').read_text())
FILES = set('SettingsView PopoverView SpeechModel OnboardingVoiceStep OnboardingView OnboardingAgentStep ChatGPTPlanOption HistoryView main Components AppState ShortcutRecorder ShareView OnboardingStyle OnboardingArt'.split())
CORE = set('Onboarding Protocol BrainLaunch Disclosure ModelPicks ControlPermission AgentAccounts ChatGPTPlan Safety CompanionNotice KeyCheck'.split())


def run(*args):
    subprocess.run(args, check=True)


def translate():
    source = ROOT / 'upstream'
    if not source.exists():
        run('git', 'clone', '--branch', 'v'+VERSION, '--depth', '1',
            'https://github.com/walidboulanouar/freefall.git', source)
    manifest = json.loads((ROOT / 'sources.json').read_text())
    for name, expected in manifest.items():
        content = (source / 'app' / name).read_bytes()
        if hashlib.sha256(content).hexdigest() != expected:
            raise RuntimeError('原版文件校验失败：'+name)
        out = SWIFT / name
        out.parent.mkdir(parents=True, exist_ok=True)
        if name.startswith('Sources/'):
            continue
        if not out.exists() or out.read_bytes() != content:
            out.write_bytes(content)
    actual = {str(f.relative_to(SWIFT)) for folder in ['Sources','Tests']
              for f in (SWIFT/folder).rglob('*') if f.is_file()}
    if actual - set(manifest):
        raise RuntimeError('构建目录含额外文件，请更换干净目录')
    changed = 0
    for name in manifest:
        if not name.startswith('Sources/'):
            continue
        path = SWIFT/name
        original = (source/'app'/name).read_bytes()
        if hashlib.sha256(original).hexdigest() != manifest[name]:
            raise RuntimeError('源文件在构建时被修改')
        app = path.parent.name == 'FreefallApp' and path.stem in FILES
        core = path.parent.name == 'FreefallCore' and path.stem in CORE
        client = path.parent.name == 'FreefallClient' and path.stem == 'Companion'
        if not (app or core or client):
            if not path.exists() or path.read_bytes() != original:
                path.write_bytes(original)
            continue
        s = original.decode()
        for key, value in TEXT.items():
            if client and not key.startswith(('Available once Freefall', 'Approve Freefall')):
                continue
            if path.stem == 'BrainLaunch' and key not in ('Chinese', 'English', 'Detect automatically', 'French', 'Spanish', 'Portuguese (Brazil)', 'Hindi', 'German', 'Arabic', 'Russian', 'Japanese', 'Korean'):
                continue
            if path.stem == 'Protocol' and 'languages' not in key and not key.startswith('Fastest, but'):
                continue
            literal = '"' + key + '"'
            changed += s.count(literal)
            s = s.replace(literal, '"' + value + '"')
        if path.stem == 'Protocol':
            s = s.replace('ws://127.0.0.1:8765/v1/session','ws://127.0.0.1:18765/v1/session')
        if path.stem == 'AppState':
            s = s.replace('d.string(forKey: "voiceLanguage") ?? ""','d.string(forKey: "voiceLanguage") ?? "zh"')
        if path.stem == 'OnboardingVoiceStep':
            # Keep model management in Settings. Onboarding never downloads weights.
            s = s.replace('            speechModelList\n', r"""
            VStack(alignment: .leading, spacing: 10) {
                Label("文字输入", systemImage: "keyboard").font(.headline)
                Text("打开指令框，直接输入中文即可。使用文字不需要麦克风。")
                    .foregroundStyle(OB.ink2)
                Divider()
                if let model = LocalSpeechModel.named(state.speechModel) {
                    Label("已选择本机转写 · \(model.name)", systemImage: "waveform")
                        .font(.headline)
                    Text("语音在 Mac 上转成文字，转写内容会发送给所选模型。")
                        .foregroundStyle(OB.ink2)
                } else if state.voiceLocal {
                    Label("本机语音服务", systemImage: "waveform").font(.headline)
                    Text("语音由本机 Whisper 服务转写，文字会发送给所选模型。")
                } else {
                    Label("云端语音识别", systemImage: "cloud").font(.headline)
                    Text("使用语音时，音频将发送给你同意的服务商。只想打字可直接继续。")
                        .foregroundStyle(OB.ink2)
                }
                Text("如需更改识别方式，请前往“设置 → 语音”。").font(.callout)
            }
            .fixedSize(horizontal: false, vertical: true)
            .padding(18).frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 14).fill(OB.card))
            .overlay(RoundedRectangle(cornerRadius: 14).stroke(OB.line, lineWidth: 1))
""")
            s = s.replace('OBKeycap(text: "space")', 'OBKeycap(text: "空格")')
        if path.stem in ('OnboardingView', 'OnboardingAgentStep'):
            s = s.replace(r'\(AppState.instantDemoText)', '向下滚动')
        if path.stem == 'SettingsView':
            s = s.replace(r'"Remove all notes for \(removeNotesApp ?? "this app")?"',
                          r'"清空「\(removeNotesApp ?? "此应用")」的全部指令？"')
        if path.stem == 'OnboardingAgentStep':
            # Before consent the upstream connection closes without finishing
            # its task. Use the bundled local practice animation instead.
            s = s.replace('            firstLookSection\n', """
            if state.disclosureAccepted {
                firstLookSection
            } else {
                HStack(spacing: 12) {
                    Button(guide == .idle ? "观看本机演示" : "再看一次") { runGuide() }
                        .buttonStyle(OBTextButton(accent: true))
                        .disabled(guide.running)
                    Text(guide == .idle ? "仅使用模拟通讯录，不读取屏幕。" : guide.caption)
                        .font(.callout).foregroundStyle(OB.ink2)
                }
                if guide != .idle {
                    PracticeStage(phase: guide)
                        .frame(width: 720, height: Self.practiceHeight)
                        .scaleEffect(0.8, anchor: .center)
                        .frame(width: 550, height: 140)
                        .allowsHitTesting(false)
                }
            }
""")
        if path.stem == 'OnboardingView':
            s = s.replace('if state.voiceOn { state.playTestReply(',
                          'if flow.step == .practice && state.voiceOn { state.playTestReply(')
            s = s.replace(r'"Planned \(n) step\(n == 1 ? "" : "s"). Nothing was clicked."',
                          r'"已规划 \(n) 步，未实际点击。"')
        if not path.exists() or path.read_text() != s:
            path.write_text(s)
    print(f'已处理 {changed} 处界面文案')


def package():
    info = plistlib.loads((ORIGINAL/'Contents/Info.plist').read_bytes())
    if info['CFBundleShortVersionString'] != VERSION or info['CFBundleIdentifier'] != 'ai.freefall.app':
        raise RuntimeError('请先将原版 Freefall 0.3.0 放在 /Applications')
    run('swift','build','--package-path',SWIFT,'-c','release','--product','FreefallApp')
    if APP.exists():
        if APP.is_symlink() or APP.resolve().parent != BUILD.resolve():
            raise RuntimeError('构建目录异常')
        shutil.rmtree(APP)
    run('ditto', ORIGINAL, APP)
    contents = APP/'Contents'
    shutil.copy2(SWIFT/'.build/release/FreefallApp',contents/'MacOS/Freefall')
    info.update(CFBundleIdentifier=ID, CFBundleName='Freefall 中文版',
                CFBundleDisplayName='Freefall 中文版', CFBundleDevelopmentRegion='zh-Hans',
                NSMicrophoneUsageDescription='按住说话键时，Freefall 会听取你的语音指令。',
                NSScreenCaptureUsageDescription='查看屏幕内容，理解你的问题并核对操作结果。',
                NSAccessibilityUsageDescription='代你点击和输入，在你接管鼠标或键盘时停止。',
                NSAppleEventsUsageDescription='根据你的指令操作其他应用。',
                NSSpeechRecognitionUsageDescription='首选语音转写不可用时，使用 Apple 本机语音识别。')
    (contents/'Info.plist').write_bytes(plistlib.dumps(info))
    shutil.copy2(ROOT/'LICENSE',contents/'Resources/LICENSE-Freefall.txt')
    run('codesign','--force','--sign','-',APP)
    run('codesign','--verify','--strict',APP)
    print(APP)


if __name__ == '__main__':
    translate()
    package()
