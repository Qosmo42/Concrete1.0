# BINORYX 0.6.0 — جولة التطوير المعماري (2026-12-18)

بناءً على Matrix 0.5.4. وردية جسر دمّجت الأساس في الشجرة الرئيسية،
وأربعة وكلاء مناطق عملوا في نسخ معزولة (cfg / format / strings / scale)،
ثم دُمجت إضافاتهم موضعيًا فوق الشجرة الحالية وتحُقق من الناتج ببناء نظيف.
لا ادعاء تفوق عام على Ghidra/IDA/Rizin/angr — لم تُجرَ مقارنة على نفس
الباينريات هذه الجولة.

## دمج الجسر (الأساس الذي بُني فوقه)

- **Format**: ELF32 EM_386 (`elf_loader.cpp` + توجيه Arch::X86_32)،
  PE32/PE32+/DLL فك كامل: pe32 كان timeout 120s بلا مخرجات → اكتمل ~37s
  (404/496 دالة)، pe64 timeout → ~35s (451/500، نص hello مسترجع)،
  lib64.dll ‏6/6 cov 1.000. x87 في lifter_x86_64 بما فيه تحويل
  fldt/fstpt ‏80-bit في الـIR.
- **Data flow**: copy propagation في codegen — cat ‏−39% أسطر،
  /bin/ls ‏−16% (57,776 → 45,324 سطرًا بقياس الجسر؛ المدمج النهائي
  46,343 بعد structurize)، weak stubs لـ`sub_*` غير المسترجعة
  (undefined ‏→ 0)، توحيد globals (bash: ‏5 أخطاء conflicting types → 0).
- **Strings**: فك طبقي base64/zlib/affine-xor في string_evidence —
  أسرار VM/encoding من 0/24 إلى **23/24** (أُعيد قياسها على الشجرة
  المدمجة النهائية: 23/24، الغائب xor_cpp_aarch64)، printf format
  كـliteral (برقم خام 77 → 26، الباقي true/cat ‏13+13).
- **Scale**: ميزانية/مهلة لكل دالة (`--function-timeout` افتراضي 20s،
  watchdog يعزل الدالة المعلقة ويُصدر stub صريحًا)، `--timeout` عام،
  مخرجات جزئية متدفقة، -j في المرورين، ترتيب مطالبة hybrid
  (الأكبر بعدد العمال أولًا ثم تصاعدي)، سقف مسح سلاسل 2^26.

## منطقة CFG/Data-flow (cfg_builder + structurize + ssa)

- post-dominators دقيقة Cooper على CFG معكوسة بدل bitset بسقف
  256 تكرارًا؛ بلوكات بلا مسار خروج ipdom=−1 بدل بلوك اعتباطي
  (تحقق ضد brute-force على 3000 CFG عشوائية).
- تبسيط phi/SCCP-lite في `simplify_function`: phi تتفق مدخلاتها
  (ثابت/عنوان/قراءة snapshot) تُستبدل ويُعاد الطي لحد 8 جولات —
  نشر ثوابت عبر joins ورؤوس الحلقات.
- تنظيف AST: empty-arm if (نفي+تبديل)، طي شروط ثابتة، head-break
  مع else، goto→fallthrough/break/continue حيث يهبط فعلًا، كود ميت
  بعد terminator، تكرار ذيول خطأ صغيرة مغلقة بميزانيات، ودورات
  نسخ phi (swap) بمتغير `phi_swap` بدل ترتيب خاطئ.
- قياس المنطقة (7 عينات، نفس اللقطة): الأسطر 26,443 → 25,939
  (−504)، goto ‏784 → 752، labels ‏483 → 462، if ‏1529 → 1485.
  سلبية صادقة: empty arms في C المُصدر ارتفعت على cython-normal
  (78 → 94) لأن أذرعًا محتواها نسخ حواف يحذفها codegen liveness.

## منطقة Format/Architecture (lifter_x86_32 + lifter_x86_64)

- ELF32 PIC: `call $+5; pop` و`__x86.get_pc_thunk` تُنمذج كعنوان
  رجوع لا استدعاء مجهول — x86_32-c: صفر `sub_`، printf بـstr_، gcc -c ✓.
- fldt/fstpt ‏80-bit في x86_32، fiadd/fisub/fimul/fidiv/ficom،
  fcompi/fucompi في المعماريتين، إصلاح `faddp st(i)` أحادي المعامل
  (كان يضيع ناتج آخر عملية)، إرجاع st(0) عند ret لنتائج long double.
- Jump table نسبي 4-byte في x86_64: أهداف الحالات leaders وخلفاء
  (شكلا O0 وO2)، وإصلاح red-zone buffer `[rsp+rax-disp]`.
- vm_dispatch x86-64 (dlopen تفاضلي): O0 ‏15/30 → **32/32**،
  O2/O3 هوية 0/30 → **32/32**، O1 ‏16/32 (fx_vm_run2 باقية بالاسم).
- x87 harness دلالي x86_64: ‏22/28 (كان 9/28 قبل إصلاح faddp/ret).

## منطقة Strings/Data (بوابة decrypted_ الصارمة)

- فيتو نص صريح ≥35% حروف ويُعاد بعد قص padding البادئ وفي مسار
  referenced وmulti-XOR؛ `near_periodic` (>50% تطابق ذاتي بدورة ≤32)
  يرفض بيانات منظمة تحت مفتاح خاطئ؛ `plain_string_table`؛ كلمة
  مهيمنة؛ لا ادعاء يبدأ بمسافة/ترقيم؛ `aes_key_evidence` يرفض قيمة
  تتكرر ≥3 في مفتاح 16 (≥4/≥5 لـ24/32) مع بقاء قبول مفاتيح حقيقية
  ≥95%؛ إصلاح إعلان constructor الـglobals (g_28) كان مدمجًا أصلًا.
- طُبقت البوابة موضعيًا فوق فك الجسر الطبقي دون كسر الأسرار
  (23/24 بعد الدمج)، وامتد `near_periodic` إلى بوابة النص المفكوك
  الطبقي فأسقط ادعاءات affine دورية إضافية.
- Cython (إعلانات `decrypted_`): normal ‏9 → **0**، xorcase → 1،
  reqcase → 0، vmcase → 1، aescase → 2 (الباقي بيانات منظمة بالاسم
  أدناه). Regression ‏21 حالة: gcc -c ‏20/21 → 21/21.

## منطقة Scale/Performance (heartbeat + مسح السلاسل)

- Heartbeat في CLI: خيط ticker يطبع الزمن المنقضي وآخر (done,total)
  حقيقي عند صمت 5s — يغطي discovery/المسح/التجميع التي أظهرت 0%
  لـ600s في المصفوفة. لا نسبة مخترعة.
- مرشحات مسح السلاسل (مطابقة للمخرجات): مفاتيح قناع prefilter فقط
  (كانت مدمجة أصلًا في الرئيسية)، word-boundary prefilter، فيتو نص
  صريح مرة واحدة لكل موضع (حُدّث ليعكس شرط حروف ≥35% الجديد)،
  ضرورة terminator — نداءات evidence على python3.12: ‏45.0M → 11.7M.
- مسح متوازٍ: أقسام ≥256KiB تُقسم chunks بعدد العمال وتُدمج بترتيبها؛
  سقف العمل 2^26 يُقسم على الـchunks فيبقى المجموع كما هو.
  لم يُطبق smallest-first (hybrid الرئيسية أفضل).
- aescase: ‏>300s بلا مخرجات → يكتمل ~28-42s؛ python3.12 بـ`--timeout`
  ينهي عند الموعد بمخرجات جزئية بدل لا ملف عند 600s.

## تحقق الدمج النهائي (بناء نظيف، بلا متغيرات Capstone)

- `--version`: ‏binoryx 0.6.0 (المواضع الأربعة: CMake/pyproject/
  core.hpp/python).
- `binoryx_native_tests`: **317 passed, 0 failed, 1 skipped**.
- وحدات مربوطة: copyprop OK، strings_decoder ALL OK، scalability
  ‏11/0 (على aescase)، format_elf32_pe ‏19/0 و4 skipped (لا عينة
  DLL متاحة؛ ELF32 مع/بدون section headers).
- Core differential مجموعة (01/05/06/07/09، O0-O3): x86-64 منفذة
  **20/20**؛ aarch64 compile-check محجوب بغياب رؤوس cross في البيئة
  (ليس فشل كود — `bits/libc-header-start.h` مفقود).
- /bin/ls: ‏191 دالة، 46,343 سطرًا، `gcc -c` rc=0.
- Cython normal: ‏97 دالة، 21,963 سطرًا، decrypted_ ‏= 0، gcc -c rc=0.
  xor/req/vm/aes كلها gcc -c rc=0.
- أسرار VM/encoding على المدمج: **23/24**.

## تعارضات دمج وحسمها

- ملفات cfg وlifters وcli/main: الرئيسية مطابقة لأساس لقطات المناطق،
  فطُبقت نسخ المناطق كحزم حرفية بلا تعارض.
- string_evidence: دمج ثلاثي تعارض في 7 مواضع (الجسر أعاد هيكلة
  xor_string_evidence بطبقات فك) — حُسم بتطبيق حزم البوابة يدويًا
  فوق الحالي مع تكييف مواضعها (guard الـreferenced بعد محاولة
  الطبقات حتى لا تنكسر الأسرار).
- decompiler: تعارضان — ترتيب المطالبة (أُبقي hybrid الرئيسية
  ورُفض smallest-first كما هو مطلوب، مع إصلاح comparator تسرب من
  الدمج) ومرشح مفاتيح القناع (كان مدمجًا أصلًا بصيغة مكافئة، أُبقيت
  صيغة الرئيسية). مرشح فيتو scale حُدّث لشرط الحروف الجديد حتى
  يبقى مطابقًا للمخرجات.

## الباقي بالاسم

- ذيول تنظيف Cython المشتركة: ~728 goto باقية (أهداف كبيرة متدفقة
  لتنظيف آخر؛ تكرارها كاملة ينفخ المخرجات).
- حلقات rotated تبقى `while(1)` (77/94)؛ لا for-loop/induction
  reconstruction؛ phi congruence يحتاج SCCP كاملًا؛ لا value-range
  ولا GVN/CSE على مستوى SSA؛ critical edges لا تُقسم في CFG.
- fx_vm_run2 عند O1 (استرجاع معامل rdi)، cmp_ld ‏x<2 (إعادة استخدام
  predicate)، use_glob (وسائط long double على الستاك/MEMORY-class)،
  64_vm_interp segfault داخل glob_match (SSA)، mulpd في lifter_x86_32،
  حدود تحويل 80-bit (denormal/unnormal).
- ادعاءات decrypted_ باقية لبيانات منظمة: xorcase ‏1 (multi-XOR
  ‏22 بايت)، vmcase ‏1 وaescase ‏2 (affine-xor)؛ `aes_key_` غير
  موثق ما زال يصدر candidate (vmcase/aescase: ‏1 لكل) — البوابة
  الكاملة إصدار الموثق فقط في decompiler.
- printf برقم خام في true/cat ‏13+13؛ emit_recovered لا يهرّب `\n`.
- Type recovery أبعد من توحيد عرض globals غير منفذ.
- كلفة CPU لكل دالة (~47ms متوسط على python3.12) و`slot_target`
  التربيعي في lifter x86-64 (الـwatchdog يحتويه)؛ إكمال كامل
  لباينريات ≥3.3MB (node/python) غير مقاس؛ مستخدمو المكتبة بلا
  progress callback للـdiscovery/المسح.
