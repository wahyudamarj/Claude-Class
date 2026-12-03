# Kelas Claude AI · Skillactiv

Situs statis untuk kelas Claude dengan isi berikut:
- kurikulum 3 level × 4 pertemuan
- harga dan kuota early-bird otomatis
- booking per sesi lewat kalender, lengkap dengan pilihan kursi seperti di bioskop
- pembayaran transfer
- halaman "Atur jadwal" untuk peserta
- bahasa Indonesia/Inggris, mode terang/gelap

Tanpa build step. Cukup upload isi folder ini.

```
claude-class/
├── index.html, styles.css
├── app.js        logika halaman, kalender, kursi, atur jadwal
├── i18n.js       semua teks ID + EN (ubah kalimat di sini)
├── hero3d.js     objek 3D di halaman atas (three.js dari CDN)
├── config.js     WhatsApp, rekening, QRIS, URL Apps Script
├── assets/       favicon (+ qris.png kalau dipakai)
└── apps-script/  Code.gs + appsscript.json (backend di Google, tidak dipakai situs secara langsung)
```

Backend sudah terpasang di akun **wahyudamarjt@gmail.com**. ID project dan cara update kodenya ada di `../claude-class-gas/CATATAN.md`.

---

## Cara kerja jadwal

Jadwal bergulir otomatis dari aturan di `Code.gs` (bagian `ATURAN JADWAL`). Tanggal tidak perlu diisi manual, dan kalender bisa dibuka sampai bulan dan tahun berapa pun.

| Hari | Semi-privat |
|---|---|
| Senin, Rabu | Pemula |
| Selasa, Kamis | Menengah |
| Jumat | Lanjutan |
| Sabtu, Minggu | semua level |

- **Jam hari kerja:** 09.00 dan 19.30. Sesi 15.00 baru dibuka kalau sesi pagi dan malam di hari itu sudah penuh (`AFTERNOON_MODE: 'auto'`; bisa diganti `'always'` atau `'never'`).
- **Jam akhir pekan:** 09.00, 13.00, dan 15.30.
- **Mulai:** 14 Desember 2026 (`START_DATE`). Sesi bisa dipesan paling cepat 24 jam sebelumnya.
- **Satu sesi = maks 4 kursi, satu level.** Di akhir pekan, level sebuah sesi ditentukan oleh pendaftar pertamanya. Contohnya, Sabtu 09.00 bisa jadi kelas Pemula atau Menengah, tergantung siapa yang daftar duluan. Level lain otomatis tidak melihat jam itu.
- **Peserta bebas memilih hari tiap minggu.** Saat daftar, peserta memilih 1-4 sesi. Sisanya bisa dipilih nanti di **Atur jadwal** (bagian bawah form) pakai kode + email.
- **Ganti jadwal:** peserta bisa membatalkan sesi sampai 24 jam sebelumnya. Jatahnya kembali dan bisa dipakai di tanggal lain.
- **Privat & custom** bebas pilih jam mulai tiap 30 menit dari 07.00 sampai 20.30, hari apa saja (`PRIVATE_FIRST_START`, `PRIVATE_LAST_START`). Jam kelas semi-privat (hari kerja 09.00 & 19.30, akhir pekan 09.00, 13.00, 15.30) dan sesi yang sudah terisi otomatis dilewati. Jam lain bisa di-request lewat WhatsApp. **Custom** cuma 1 sesi, harganya menyusul.
- **Bentrok:** jam yang bentrok dengan acara lain di Google Calendar-mu (plus jeda 15 menit) otomatis disembunyikan.
- **Libur:** buat acara **seharian** berjudul `Libur` atau `Cuti` di Google Calendar. Seluruh hari itu tertutup. Acara seharian dengan judul lain (ulang tahun, pengingat) tidak memblok.

## Pembayaran dan verifikasi

1. Peserta klik **Kirim pendaftaran** dan langsung dapat **kode peserta** (mis. `CL-7KQ2`). Kursinya **ditahan**, dan peserta lain melihatnya bergaris "Ditahan".
2. Peserta punya **2 jam** (`HOLD_HOURS`) untuk transfer dan mengisi **Google Form bukti pembayaran**. Tombol di situs dan link di email sudah mengisi kode pesertanya otomatis.
3. Jawaban form masuk ke tab **Bukti Bayar**. Script mengisi kolom di ujungnya: nama terdaftar, paket, total tagihan, status booking, dan **Status verifikasi** = `Pending`.
4. Cocokkan dengan mutasi rekening, lalu ubah **Status verifikasi**:
   - **Valid:** pendaftaran jadi Lunas, kursi resmi terbooking, undangan Google Calendar + Meet terkirim.
   - **Invalid:** peserta dapat email untuk kirim ulang bukti. Kursi tetap ditahan sampai batas 24 jam.
5. Kursi otomatis kosong lagi (dicek tiap 10 menit) kalau:
   - lewat 2 jam tanpa bukti, atau
   - bukti sudah masuk tapi belum kamu tandai Valid dalam **24 jam** sejak daftar (`VERIFY_HOURS`).

Mau ada upload foto bukti transfer? Buka form-nya, tambah pertanyaan tipe **File upload**. Catatan: pengisi form jadi wajib login akun Google.

## Google Sheet

https://docs.google.com/spreadsheets/d/1w810Y2VWoVO7L-uYiu2ubAXErRwAbHw9wRwSffw-mSY/edit

| Tab | Isi |
|---|---|
| **Booking** | satu baris per pendaftar: kode, status, paket, level, kontak, total, batas bayar, jatah sesi |
| **Jadwal** | satu baris per kursi per sesi: kode, waktu mulai, level, nomor kursi, nama, status |
| **Sesi** | ringkasan otomatis berapa kursi terisi di tiap sesi |
| **Bukti Bayar** | jawaban Google Form + kolom Status verifikasi (Pending / Valid / Invalid) |

Menu **Kelas Claude** di toolbar Sheet:
- **Konfirmasi lunas (baris terpilih):** pilih baris di tab Booking setelah dana masuk. Script membuat event Google Calendar + Meet untuk tiap sesi dan mengundang peserta. Satu sesi = satu event, dan peserta lain di sesi yang sama ditambahkan sebagai tamu. Sesi yang ditambahkan peserta setelah lunas langsung masuk Calendar.
- **Batalkan pendaftaran:** semua kursinya dilepas dan peserta dikeluarkan dari event.
- **Lepas booking yang lewat batas bayar:** sama dengan trigger otomatis tiap jam.

## Yang bisa kamu ubah

| Apa | Di mana |
|---|---|
| Hari per level, jam, tanggal mulai, jumlah kursi | `Code.gs` → bagian `ATURAN JADWAL`, lalu update deploy (lihat CATATAN.md) |
| Harga dan kuota early-bird | `Code.gs` → `PRICES`, `EARLY_BIRD_QUOTA` |
| Kalimat di situs (ID/EN) | `i18n.js` |
| WhatsApp, rekening, QRIS | `config.js` (tampilan situs) **dan** `Code.gs` (email otomatis) |

Teks FAQ soal hari dan jam ada di `i18n.js` (kunci `a2`, `a3`). Ubah juga kalau aturan jadwalnya berubah.

## Deploy situs

### GitHub Pages lewat GitHub Desktop
Folder ini sudah tersambung ke repo **wahyudamarj/Claude-Class**. Jangan pakai *New repository* lagi.
1. Ubah file → GitHub Desktop → **Commit to main** → **Push origin**.
2. Pertama kali saja: github.com → repo → **Settings → Pages** → Branch `main` / `(root)` → Save.
3. Kalau me-*Remove* repo dari GitHub Desktop, **jangan centang** "Also move this repository to Trash".
4. Situs muncul di `https://wahyudamarj.github.io/Claude-Class/` (URL ini juga dipakai di email otomatis, `SITE_URL`).

Update berikutnya: GitHub Desktop → Commit → **Push origin**.

### Netlify
Drag folder `claude-class` ke https://app.netlify.com/drop. Kalau pakai Netlify, ganti `SITE_URL` di `Code.gs` dengan URL Netlify-nya.

## Batas gratis
Gmail biasa bisa mengirim sekitar 100 email/hari lewat Apps Script. Satu pendaftaran memakai 2 email (peserta + kamu).
