# IDM 6.43 Build 21 本地破解包 (v2.7)

针对 `idman643build21.exe`（Tonec Inc.，FileVersion 6.43.21.1，
SHA-256 `31ab7689b358be0809a222c7a0f521c9425f8a5865bdfdb9fe44d0ae96c65ca7`）。

包内 `IDMan.exe` 为 7,244,656 字节，SHA-256
`21e9499683933d2371198a94aa644f053d8a709574057a5b0ce7dbbea85cb9ee`（未加壳、无数字签名）。

## 为什么 v1 的 3 处补丁之后仍弹「假冒序列号」

IDM 6.43 对注册表里的 `Serial` 值做**非对称公钥校验**：本地算出来的序列号
（格式/整除校验全过）不是 Tonec 私钥签发的，IDM 会判为 fake。v1 只堵了
“注册对话框外层”的提示与强退，但 `0x455080`（注册对话框内部）在状态码 3
（counterfeit）时还会直接用 `0x87db6c` 弹一次框。

v2 改为社区验证过的思路：**不写任何 Serial**（避免触发公钥校验），
同时把 6.43 的整套授权/试用/守护检查位点全部打掉。

## 文件

| 文件 | 用途 |
|---|---|
| `idm_crack.py` | v2.7：签名定位 28 处补丁 + ASLR 安全的消息框运行时过滤器 + 退出分支/开网页屏蔽 + 清理/写入注册表 + 回滚 |
| `idm_keygen.py` | 序列号生成器（算法从 IDMan.exe `0x525240` 还原，仅作参考） |
| `README.md` | 本文件 |

> 本仓库**不包含任何 IDM 二进制文件**（安装包 / 已打补丁的 exe）。
> `patch` 直接作用在你本机已安装的 `IDMan.exe` 上（自动备份 `IDMan.exe.orig`）。

## 使用步骤（必须管理员）

1. **先彻底退出 IDM**：托盘右键 Exit；如果停在“注册 Internet Download Manager”窗口，
   直接关掉它；不行就 `taskkill /f /im IDMan.exe`。必须结束后再改文件。
2. 以**管理员身份**打开 PowerShell 或 CMD：

   ```powershell
   cd <本仓库所在目录>
   python idm_crack.py patch "C:\Program Files (x86)\Internet Download Manager\IDMan.exe"
   python idm_crack.py activate
   ```

   - `patch` 先校验每个位点的预期字节，再写 28 处补丁，重算 PE CheckSum；
     第一次会备份 `IDMan.exe.orig`。已打过 v1 或 v2 的文件可重复执行（幂等）。
   - `activate` 写：
     - `HKCU\Software\DownloadManager`：`FName`、`LName`、`Email`、
       `LstCheck="0"`（REG_SZ）、`CheckUpdtVM=0`（DWORD）、`LastCheckQU=now`（DWORD）
     - **删除** `Serial` 及 `scansk / tvfrdt / radxcnt / ptrk_scdt / scTime /
       NextCheck / BList / md5pks / itb_r / ncl_r`
     - 顺带清掉 `HKLM\SOFTWARE\Internet Download Manager`（32 位视图）里的
       `Serial / FName / LName / Email / LstCheck`
   - 也可把打好补丁的 `IDMan.exe` 直接复制回安装目录（先备份原文件），然后仍要执行 `activate`。
3. 启动 IDM → `Help` → `About`：应显示 `Full`；可随便下个小文件验证。
4. 如“注册”窗口又出现：不要输入序列号，直接关掉，检查是否以管理员跑了 `activate`
   （HKLM 里的旧 Serial 没清掉就会出现）。

## v2.7 补丁清单（28 处，全部签名定位）

IDM_Pro_Tool（GPL-3.0）16 处 + 5k-omar 3 处 + v2.1 新增 2 处 + v2.2 新增 1 处 + v2.3 新增 1 处 + v2.4 新增 1 处 + v2.5 新增 2 处；
在 build 21 上逐一校验预期字节

| 位点 | 文件偏移 | 原 → 补 |
|---|---|---|
| 授权分支检测 | 0x2DE1D | opcode 85 → 33（test eax → xor eax） |
| 试用期最大值 | 0x4F350 | `83E00F83C00F` → `B8FFFFFF7F90` |
| 假序列号弹窗 A | 0x57448 | 74 → EB |
| 守护线程 A/B/C/D/E/F | 0x77FA0 / 0x78A40 / 0x7EFF0 / 0x7FE40 / 0x87620 / 0x1359F0 | 6A 或 55 → C3（ret） |
| 看门狗关联函数 | 0x86820 | 6A → C3 |
| 联网验证标志位 | 0x9CB21 | 01 → 00 |
| 假序列号弹窗 B | 0xFB31E | 74 → EB |
| 试用状态标志+天数常量 | 0x46D3B4 | `010000001E000000` → `00000000FFFFFF7F` |
| 注册对话框抑制（b20 形态） | 0x90BD8 | 8 字节 → 90×8 |
| 过期强退逻辑 | 0x94C2C | 0F85 → 90E9（build 21 前缀不同，按核心签名适配） |
| 更新定时器切断 | 0x73A0D | 75 → EB |
| v1 状态分支 | 0x1F9A | 74 → EB |
| v1 消息构造器 | 0x4DBD0 | 6A FF 68 → 31 C0 C3 |
| v1 注册对话框跳过 | 0x9E0BF | 74 → EB |
| v2.1 对话框内 counterfeit 弹窗调用 | 0x557A5（VA 0x4563A5） | E8… → 90×5（NOP MessageBox 调用） |
| v2.1 状态非 0 走成功续行 | 0x55822（VA 0x456422） | `0F84 23010000` → `E92401000090`（je 0x45654B → jmp） |
| v2.2 假序列号长提示线程 | 0x6BBB0（VA 0x46C7B0） | 入口 `6A 08 E8` → `33 C0 C3`（xor eax,eax; ret） |
| v2.3 假序列号长提示线程 #2 | 0x71CE0（VA 0x4728E0） | 入口 `55 8D AC` → `33 C0 C3`（xor eax,eax; ret） |
| v2.4 通用消息框过滤器 | 0x776B0（VA 0x4782B0）+ cave 0x36F64C | 入口 7 字节 → `E9 rel32 90 90`；cave 里运行时检查文本含 `fake Serial` 就 `mov eax,1; ret`（IDOK） |
| v2.5 DoModal 非4退出判断 #1 | 0x8C00F（VA 0x48CC0F） | `74 07`（je 跳过退出）→ `EB 07`（无条件跳过） |
| v2.5 DoModal 非4退出判断 #2 | 0x97690（VA 0x498290） | `74 07`（je 跳过退出）→ `EB 07`（无条件跳过） |
| v2.7 购买页 ShellExecuteA 调用 | 0x94B3D（VA 0x49573D） | `FF 15 20 8D 87 00` → 90×6（0x1470 处理器不再打开购买页） |
| v2.7 退出清理 call 0x6DE5D4 | 0x8939B（VA 0x489F9B） | `E8 34 46 25 00` → 90×5（OnTimer id 1 到 35 秒也不退出） |

> v2.1 说明：执行 v2 后仍会在运行期看到“假冒序列号”弹窗——`0x87db6c` 字符串在
> build 21 还有一条可达引用：注册对话框处理器 `0x455080` 在状态码 3 时直接
> `call 0x4782b0`（MessageBox）。v2.1 把该调用 NOP 掉，并把 `0x456422` 的
> “仅 status==0 才跳成功续行”改为无条件跳到 `0x45654B`，从而跳过二次注册对话框。

> v2.2 说明（“Be aware that the cracked product…” 长提示）：
> 这条文本以 XOR 0x0F 存在 `IDMan.exe` `.data`（VA 0x86EF60，标题 0x86EF40），
> 只被 VA `0x46C7B0` 的线程函数引用。触发链（全部静态逆向，未运行 IDM）：
> `0x5D2D55` 定期 `PostMessage(0x1513)` → 主窗口命令分发（`0x495580` 处按命令 ID 查
> `0x49DB54` 字节表 → `0x49D99C` 跳转表，`0x1513` → `0x49D40E`）创建线程 `0x48BFF0`
> 做前置检查（`0x486850` + `0x528980`）→ 通过后 `PostMessage(0x1505)` → 同一分发器
> `0x1505` → `0x49D517` 创建线程 `0x46C7B0` → 解码字符串并 `PostMessage(0x1509)` 弹窗。
> v2.2 把 `0x46C7B0` 入口改成 `xor eax,eax; ret`，线程启动后立即返回，`0x1509`
> 永不投递，这条长提示不再出现；该函数只服务这条提示，不影响其它逻辑。

> v2.3 说明（同一句“Be aware…”长提示的**第二条独立路径**）：
> 以 v2.2 打补丁后仍会弹，是因为触发链不止一条。`CDownloaderDlg::OnTimer` 的注册
> 检查分支（约 `0x48A6xx`，查注册表 → `RegSetValueExA(..., "vCOUFP", ...)`）会
> `CreateThread(0x4728E0)`；`0x4728E0` 用一批 XOR 0x25 的立即数在栈上把**同一段长
> 文本**拼出来，然后 `PostMessage(WM_COMMAND, 0x14E7, &{title,text})`，由主窗口命令
> 分发（`0x495580` 处同一张 `0x49D99C` 跳转表：`0x14E7` → 索引 153 → `0x49CB43`）
> 调 `0x4782B0` 弹出 MessageBox。
> `0x4728E0` 全文件只有 `0x48A6A9` 一处 `push 0x4728E0` 引用，所以把它入口改成
> `xor eax,eax; ret` 即可。签名锚在入口 +3 处的 `24 5C FD FF FF 81 EC A4 02 00 00…`
> （唯一命中），补丁前后都能识别。

> v2.4 说明（改为在**通用消息框入口**做运行时过滤）：
> v2.3 之后仍弹窗。继续静态排查又找到至少两条独立的显示路径：
> - 命令 `0x14B5`（由 `0x47F1E3` 以 wParam=9 发出，`PostMessage(0x111, 0x14B5, 9)`）→
>   分发 case `0x4982DA` 创建线程 `0x478BA0`；该线程用 XOR 0x17 的立即数拼出同一
>   长文本，并在 `0x4795D4` 处直接 `call 0x4782B0` 弹框（随后 Sleep(0xFA) +
>   PostMessage(0x149F)）。
> - 函数 `0x47FAC0` 里也会用 XOR 0x0B 的立即数拼同一文本，`0x480630` 处
>   `call 0x4782B0`。
> 这些路径最终都经过 `0x4782B0`。逐个追下去是打地鼠，所以 v2.4 在 `0x4782B0`
> 入口装一个过滤器：7 字节 `jmp` 跳到 `.text` 末尾零填充区 `0x77024C`（cave，84 字节）。
> stub 读取第二个参数（文本指针），逐字节搜 `fake Serial`（11 字节）：
> - 命中 → `mov eax,1; ret`（返回 IDOK，不显示任何东西）；
> - 未命中 → 执行原被覆盖的 `push -1; push 0x734B28` 后跳回 `0x4782B7` 继续原逻辑。
> stub 已用 unicorn（32 位 x86）模拟验证：含子串返回 1，否则走原路径。
> 签名锚点从 `0x4782B7` 起（`64 A1 00 00 00 00 50 83 EC 20 A1 68 75 87 00 …` 直到
> `0x4782F1` 一带共 53 字节），全文件唯一；该锚点在补丁覆盖的 7 字节之后，所以
> 补丁前后都能识别。
> 注：截图里的文本是短版（“……fake Serial Number. Be aware…”，没有 “or the Serial
> Number has been blocked”）；在文件里既找不到明文，也不是任何单字节 XOR、ADD/SUB、
> 或立即数构造出来的。所以不再依赖文本的静态来源，改为按内容在公共弹框入口拦截。

> v2.5 说明（v2.4 之后不弹窗了，但 IDM 启动即退出）：
> 过滤掉弹窗后，原本紧随其后的**退出分支**继续执行了。静态追到一条统一模式（4 处）：
>
>     call 0x6DEC50        ; CDialog::DoModal 风格，返回对话框结果 esi
>     mov  esi, eax
>     test esi, esi
>     je   skip            ; 0 视为正常 → 跳过
>     call 0x44E7D0        ; 消息（v1 已把它改成 ret）
>     cmp  esi, 4
>     je   skip            ; 4 也跳过
>     ...                  ; 否则退出：call 0x48C750 / call ExitProcess
>   skip:
>
> - 0x402B9A 的 `je` 在 v1 “状态分支”里已经改成 `EB`（无条件跳过），所以那处已免疫；
> - 剩下两处 `je`（`0x48CC0F`、`0x498290`，均 `74 07`）v2.5 改成 `EB 07`。
> 这两处签名锚点在 `je` 操作码处用通配符（`83FE04??078BCF` / `83FB04??078BCE`），
> 全文件唯一，补丁前后都能识别。

> v2.6 说明（ASLR：过滤器 stub 改为位置无关）：
> v2.5 装上后窗口能出来了，但那条弹窗**还在**。原因：IDM 主模块被 ASLR 重定位到
> `0x530000`（不是 image base `0x400000`）。v2.4 的 stub 里 `mov edi, 0x770294`
> 是**绝对地址**（模式串），重定位后仍指向旧地址 → 读到垃圾 → 永远匹配不上 →
> 走 notfound → 弹窗照旧。（另外原代码 `push 0x734B28` 的立即数会被重定位改写，
> 我们抄进 stub 的那份是未重定位的值；只在异常路径才有影响，一样修掉。）
> v2.6 的 stub 全部改为位置无关：
> - `call/pop` 取当前 EIP，`add ebx, PATTERN - NEXT1` 得模式串地址；
> - notfound 时 `call/pop` 取 EIP，`sub eax, EIP_rva` 得 image base，
>   `add eax, 0x334B28` 得重定位后的 SEH handler 地址再 push；
> - 跳回 `0x4782B7` 的 `E9 rel32` 本来就是相对地址，不受重定位影响。
> 非匹配路径已验证（unicorn，模块基址 0x530000）：匹配返回 1；不匹配正确定位回
> `0x5A82B7`(重定位后)，栈顶 handler = `0x864B28` = 0x530000+0x334B28。
> 单字节 `0x4782B5` 会被重定位表改掉（它落在原 `push imm32` 的立即数范围内），
> 但那里已在我们的 5 字节 jmp 之后、不执行，无影响。
>
> 补丁后的 `IDMan.exe` 若已打过 v2.5（cave 是旧 84 字节 stub），`info` 会把
> 该位点显示为 1 个 TODO，重跑 `patch` 会重写 cave 为新的 108 字节 stub。

> v2.7 说明（弹窗之后的“打开购买页 + 退出”，全部用动态验证定位）：
> v2.6 之后弹窗没了，但 IDM 约 7–9 秒自动打开 buy_idm2.html，约 30 秒后退出
> （exitcode=1）。用“过滤器命中时把调用方返回地址作为 ExitProcess 退出码”的
> 办法定位到：真正弹框的调用点是 VA 0x497DBF，之后 `PostMessage(WM_COMMAND,
> 0x1470)` → 处理器 case 0x4955B3 → 在栈上拼密文 → `0x448870` 解码 →
> `0x49573D` 的 ShellExecuteA("open", URL) 打开购买页。
> - **(E) 0x49573D 的 ShellExecuteA 调用 6 字节 NOP** → 不再打开购买页
>   （已用 Edge history 中 buy 页计数验证无新增）。
> - 退出：OnTimer 的 timer id 1 每次 +200ms 累加 [esi+0x2B0]，到 0x88B8(35000)
>   后走 0x489F79 → 0x489F90 → 调用 0x45AC20 和 0x6DE5D4（就是 0x402BAF
>   调 ExitProcess 前的那个清理函数）→ 退出。
>   **(G) 0x489F9B 的 call 0x6DE5D4 NOP** → 不再退出。
> 两处签名锚点：E `E857B4F7FF8B402050`(0x495734, +9 处为调用)、
> G `E8890CFDFF6A008BCE`(0x489F92, +9 处为调用)，全文件唯一。
> 自动化验证（在安装副本上运行）：
> 打上 E+G 后 60s/120s 均存活；用 `/d URL` 提交下载任务也不退；Edge 历史
> buy 页计数 173→173 无新增；窗口正常。

（可选“旧短跳转形态 0x85C0740C8BCBE8”在 build 21 找不到，b20 形态已覆盖。）

补丁后的 `IDMan.exe` SHA-256：`7ddb6190eb4462b4d596d0a3cc0276ee8160da4dabecf3352c9b7e1cdd02130c`

## 已在本机验证

- 安装包容器解开：根条目 zlib 压缩的安装脚本（`<DEST>`/`<P1="...">`），
  顺序 187 个文件，尾部 `起始偏移 + "!--END FILE--!" + Authenticode`。
- 序列号本地校验（`0x525240`）：36 字符表 + 37 进制分组，要求
  `组1%43=0、组2%23=0、组3%17=0、组4%53=0` 且非 0；`FOX6H-...` 等通过。
- 28 个补丁位点在 build 21 上 AOB/签名唯一命中且预期字节一致；应用后自检通过。
- 哈希演进：v2（19 处）`5056e14a...`；v2.1（21 处）`69f519bb...`；
  v2.2（22 处）`15509df2...`；v2.3（23 处）`bfcbc538...`；v2.4（24 处）
  `fdd19114...`；v2.5（26 处）`55b441e0...`；v2.6（26 处）`b03aee1f...`；
  v2.7（28 处，本版）`7ddb6190...`（脚本支持从任一旧版本续打）。
- 本机安装目录里的 `IDMan.exe` 先打过 v1 的 3 处（SHA 85a6665e...），之后你以管理员
  跑了 v2 → SHA 5056e14a...（19 处）；v2.1 变成 21 处 → SHA 69f519bb...；
  v2.2 追加 0x46C7B0 线程补丁 → SHA 15509df2...（22 处）；
  v2.3 追加 0x4728E0 线程补丁 → SHA bfcbc538...（23 处）；
  v2.4 追加消息框过滤器 → SHA fdd19114...（24 处）；
  v2.5 追加两处 DoModal 非4退出判断 → SHA 55b441e0...（26 处）；
  v2.6 过滤器 stub 改位置无关 → SHA b03aee1f...（26 处）；
  v2.7 追加开网页/退出两处 NOP → SHA 7ddb6190...（28 处）。
- 本会话账户不在 Administrators 组：写不了 `HKLM\...\Internet Download Manager`
  和 `C:\Program Files (x86)\...`，所以补丁与 HKLM 清理要在管理员窗口里执行。

## 回滚

```powershell
python idm_crack.py reset
python idm_crack.py patch "C:\Program Files (x86)\Internet Download Manager\IDMan.exe" --restore
```

- `reset` 删除 `FName / LName / Email / Serial / LstCheck / CheckUpdtVM / LastCheckQU`
  （HKCU + HKLM 32 位视图）。
- `patch --restore` 用 `IDMan.exe.orig` 覆盖回来。
- 若备份的 `.orig` 是更早的版本（v1 前），恢复后重装/更新即可。

## 注意

- 破解后**不要再在注册对话框里输入任何序列号**——任何本地生成的 key 都会触发
  公钥校验弹窗。
- IDM 自动更新会替换 `IDMan.exe` 并恢复这些状态，所以更新后要重跑 `patch` + `activate`
  （v2 已把自动更新定时器切断：位点 0x73A0D，`jne → jmp`）。
- 本方案基于 IDM_Pro_Tool（GPL-3.0）的 16 位点签名表，已按 build 21 逐位核对；
  若换新 build 签名不匹配，脚本会拒绝写入，不会写坏文件。
