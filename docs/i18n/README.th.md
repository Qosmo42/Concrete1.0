<div align="center">

<img src="../../icons/icon128.png" width="96" alt="Click Recorder">

# Click Recorder: Auto Clicker

บันทึกสิ่งที่คุณทำในเบราว์เซอร์แล้วเล่นซ้ำ ทั้งการคลิก การพิมพ์ เมนู ป๊อปอัป และการเปลี่ยนหน้า ด้วยจังหวะเดิมของคุณ ฟรี โอเพนซอร์ส และเป็นส่วนตัว

[English](../../README.md) · [العربية](README.ar.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Português](README.pt-BR.md) · [Русский](README.ru.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [हिन्दी](README.hi.md) · [বাংলা](README.bn.md) · [Bahasa Indonesia](README.id.md) · [Türkçe](README.tr.md) · [Italiano](README.it.md) · [Tiếng Việt](README.vi.md) · [Polski](README.pl.md) · [Українська](README.uk.md) · [Nederlands](README.nl.md) · [فارسی](README.fa.md) · [اردو](README.ur.md) · **ไทย** · [Kiswahili](README.sw.md)

</div>

<div dir="ltr">

> นี่คือฉบับแปล รายละเอียดทั้งหมดอยู่ใน [README ภาษาอังกฤษ](../../README.md)

<img src="../hero.png" alt="Click Recorder" width="100%">

## ฟีเจอร์

- บันทึกการคลิก ดับเบิลคลิก คลิกขวา การพิมพ์ ดรอปดาวน์ และการเปลี่ยนหน้า พร้อมจังหวะเวลาจริง
- รอให้เมนูและกล่องโต้ตอบปรากฏ และหาปุ่มจากข้อความ แม้หน้าเว็บจะเปลี่ยนไป
- ยังบันทึกและเล่นต่อได้หลังรีโหลดหน้าหรือไปยังเว็บอื่น
- แถบบนหน้าเว็บพร้อมปุ่มหยุด และปุ่มลัด `Alt+Shift+R` กับ `Alt+Shift+P`
- วนซ้ำ (N ครั้งหรือไม่สิ้นสุด) ความเร็ว ระยะห่างคงที่ จังหวะสุ่มเหมือนคน นับถอยหลัง จำกัดเวลา
- ตัวแก้ไขขั้นตอน โปรไฟล์ที่ตั้งชื่อได้ และส่งออก / นำเข้าเป็นไฟล์ .json
- **Beta** · AI ตัวไหนก็เขียนการบันทึกให้คุณได้ และเซิร์ฟเวอร์ MCP ช่วยให้แอป AI สร้างไฟล์เองได้
- เป็นส่วนตัว: ไม่ต้องมีบัญชี ไม่ติดตาม ไม่ส่งข้อมูลออกเครือข่าย และไม่บันทึกรหัสผ่านเด็ดขาด
- เปิดในแผงด้านข้างได้ และยังเล่นต่อในแท็บเบื้องหลังหรือหน้าต่างที่ย่อไว้

## การติดตั้ง

1. ดาวน์โหลด .zip จาก [รุ่นล่าสุด](https://github.com/nourddinak/auto-clicker-extension/releases/latest) แล้วแตกไฟล์
2. เปิด `chrome://extensions` แล้วเปิด “โหมดนักพัฒนาซอฟต์แวร์”
3. คลิก “โหลดส่วนขยายที่คลายการบีบอัด” แล้วเลือกโฟลเดอร์
4. รีโหลดแท็บที่ต้องการใช้งาน

## วิธีใช้

1. กด **● Record** (หรือ `Alt+Shift+R`) แล้วทำงานของคุณ
2. คลิก **■ Stop recording** บนแถบด้านล่างของหน้า
3. กด **▶ Play** (หรือ `Alt+Shift+P`) หยุดได้ทุกเมื่อด้วย **■ Stop** หรือ Esc
4. บันทึกไว้ใน **Profiles** เพื่อใช้ภายหลัง

## ให้ AI เขียนการบันทึก (beta)

ป๊อปอัป → **AI** → **Copy AI instructions** วางลงใน AI ตัวไหนก็ได้แล้วอธิบายงาน บันทึกคำตอบเป็นไฟล์ .json แล้วนำเข้าที่ **Profiles** นักพัฒนาเชื่อมต่อเซิร์ฟเวอร์ MCP ได้ด้วย: ดู [README ภาษาอังกฤษ](../../README.md#-let-an-ai-write-a-recording-beta)

## ความเป็นส่วนตัว

สิทธิ์เดียวที่ใช้คือ `storage` ไม่มีข้อมูลใดออกจากเบราว์เซอร์ของคุณ

## สัญญาอนุญาต

MIT © 2026 [nourddinak](https://github.com/nourddinak)

</div>
