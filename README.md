# MP3 Web Player (GitHub Pages)

เว็บเครื่องเล่นเพลง MP3 แบบ Static HTML5 พร้อมสคริปต์สแกนไฟล์ในโฟลเดอร์ `mp3/` และอัปโหลดขึ้น **GitHub Pages** ด้วยคลิกเดียว (`publish.bat`)

## โครงสร้างไฟล์

```text
App33_player/
├── index.html          # หน้าเว็บเครื่องเล่นเพลง MP3
├── style.css           # สไตล์ Dark Studio รองรับมือถือและคอมพิวเตอร์
├── app.js              # ระบบเล่นเพลง, Loop, Random, ค้นหา และโหลดไฟล์จากเครื่อง
├── publish.ps1         # สคริปต์สแกน mp3/ สร้าง playlist และ git push ขึ้น GitHub
├── publish.bat         # ดับเบิลคลิกเพื่อรัน publish.ps1 บน Windows
├── .nojekyll           # ให้ GitHub Pages เสิร์ฟไฟล์ทั้งหมดตามปกติ
├── .gitignore
├── README.md
└── mp3/
    ├── README.txt
    ├── playlist.json   # สร้างอัตโนมัติโดย publish.ps1 (สำหรับ GitHub Pages)
    └── playlist.js     # สร้างอัตโนมัติโดย publish.ps1 (สำหรับเปิด index.html ในเครื่อง)
```

## วิธีใช้งาน

### 1. เพิ่มเพลง Default
1. วางไฟล์เสียง (`.mp3`, `.wav`, `.ogg`, `.m4a`, `.flac`, `.aac`, `.opus`) ลงในโฟลเดอร์ `mp3/` หรือจะแยกเป็นโฟลเดอร์ย่อยตามอัลบั้มก็ได้ เช่น `mp3/Album 01/01 - My Song.mp3`
2. แนะนำให้ตั้งชื่อไฟล์แบบ **`ชื่อศิลปิน - ชื่อเพลง.mp3`** เพื่อให้หน้า Player แยกชื่อศิลปินและชื่อเพลงให้อัตโนมัติ
3. GitHub จำกัดขนาดไฟล์ไม่เกิน **100 MB ต่อไฟล์** (สคริปต์จะเตือนถ้าเกิน 50 MB และหยุดก่อน push ถ้าเกิน 100 MB)

### 2. เปิดฟังในเครื่อง (Local)
- ดับเบิลคลิก `publish.bat` หรือรัน `powershell -NoProfile -ExecutionPolicy Bypass -File .\publish.ps1 -BuildOnly` เพื่ออัปเดต `mp3/playlist.js`
- เปิดไฟล์ `index.html` ด้วยเบราว์เซอร์ได้ทันที (ไม่ต้องเปิด local server)

### 3. Publish ขึ้น GitHub Pages
1. สร้าง Repository ใหม่ (แบบเปล่า ๆ) บน GitHub
2. ดับเบิลคลิกไฟล์ **`publish.bat`**
   - ครั้งแรกสคริปต์จะถาม **GitHub Repository URL** (เช่น `https://github.com/username/repo.git`)
   - สคริปต์จะสร้าง `mp3/playlist.json` & `mp3/playlist.js`, ทำ `git init` (ถ้ายังไม่มี), `git commit` และ `git push -u origin main` ให้อัตโนมัติ
3. เปิด GitHub Pages บนเว็บ GitHub:
   - เข้าที่ Repository → **Settings** → **Pages**
   - ภายใต้ **Build and deployment** → Source: **Deploy from a branch**
   - เลือก Branch: **`main`** และ Folder: **`/ (root)`** → กด **Save**
4. ครั้งต่อไปที่เพิ่มหรือลบเพลงใน `mp3/` แค่ดับเบิลคลิก `publish.bat` อีกรอบได้เลย

> **พารามิเตอร์เพิ่มเติม (PowerShell):**
> - `.\publish.ps1 -BuildOnly` — อัปเดต playlist เท่านั้น ยังไม่ push
> - `.\publish.ps1 -RepoUrl "https://github.com/user/repo.git"` — ระบุ URL ผ่าน command line
> - `.\publish.ps1 -Message "Add new songs"` — กำหนดข้อความ commit เอง

## ฟีเจอร์เครื่องเล่นเพลง

- **Default MP3**: โหลดรายการเพลงจากโฟลเดอร์ `mp3/` ของเว็บไซต์อัตโนมัติ
- **โหลด Playlist จากเครื่องผู้ใช้**:
  - กดปุ่ม **เลือกไฟล์** (เลือกได้หลายไฟล์)
  - กดปุ่ม **เลือกโฟลเดอร์**
  - **ลากและวาง (Drag & Drop)** ไฟล์หรือทั้งโฟลเดอร์ลงบนหน้าเว็บได้ทันที
  - ลบรายเพลงหรือล้างรายการในเครื่องได้ และสลับกลับไปฟัง **Default MP3** ได้ตลอดเวลา
  - ไฟล์จากเครื่องจะเล่นในเบราว์เซอร์โดยตรง ไม่มีการอัปโหลดขึ้นเซิร์ฟเวอร์
- **ปุ่มควบคุมมาตรฐาน**: Play / Pause, Previous, Next, Stop, Seek bar, Volume slider + Mute
- **Loop 3 โหมด**: ปิด → วนทั้งรายการ → วนเพลงเดียว
- **Random / Shuffle**: สุ่มลำดับเพลงแบบ Fisher-Yates (ไม่ซ้ำเพลงเดิมในรอบเดียว)
- **ค้นหาเพลง** ตามชื่อเพลง ศิลปิน หรือชื่อโฟลเดอร์
- **รองรับ Media Keys** ของคีย์บอร์ด/ระบบปฏิบัติการ และจำค่าระดับเสียง/Loop/Shuffle ไว้ในเครื่อง

## คีย์ลัด (Keyboard Shortcuts)

| ปุ่ม | การทำงาน |
| :--- | :--- |
| `Space` | เล่น / หยุดชั่วคราว |
| `←` / `→` | ถอยหลัง / เดินหน้า 5 วินาที |
| `↑` / `↓` | เพิ่ม / ลดระดับเสียง |
| `N` / `P` | เพลงถัดไป / เพลงก่อนหน้า |
| `L` | สลับโหมดวนซ้ำ (ปิด / ทั้งรายการ / เพลงเดียว) |
| `S` หรือ `R` | เปิด/ปิด สุ่มเพลง (Shuffle) |
| `M` | ปิด/เปิดเสียง (Mute) |
