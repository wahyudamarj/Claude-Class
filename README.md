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
├── stack3d.js    tumpukan 3D level di bagian kurikulum
├── theater3d.js  kursi bioskop 3D di pemilihan batch
├── config.js     WhatsApp, rekening, QRIS, URL Apps Script
├── assets/       favicon (+ qris.png kalau dipakai)
└── apps-script/  Code.gs + appsscript.json (backend di Google, tidak dipakai situs secara langsung)
```

Backend sudah terpasang di akun **wahyudamarjt@gmail.com**. ID project dan cara update kodenya ada di `../claude-class-gas/CATATAN.md`.

---

## Cara kerja jadwal

### Semi-privat = batch berjudul
- **Batch** = 1 level, 4 pertemuan seminggu sekali di hari dan jam yang sama, maksimal 4 kursi. Contoh judul: *Pemula · Batch 03 · Selasa malam*.
- Keempat tanggal dan judul materinya tampil sejak awal, misalnya *Sesi 2 · Prompt yang jelas*.
- Kamu cukup mengisi **jam mengajar mingguan** di `Code.gs` → `TEACHING_SLOTS` (hari, jam, level yang boleh). Defaultnya mengikuti aturan lama:

  | Hari | Level | Jam |
  |---|---|---|
  | Senin, Rabu | Pemula | 09.00, 19.30 |
  | Selasa, Kamis | Menengah | 09.00, 19.30 |
  | Jumat | Lanjutan | 09.00, 19.30 |
  | Sabtu, Minggu | semua level | 09.00, 13.00, 15.30 |

- **Batch dibuka otomatis.** Tiap level selalu punya minimal 2 batch yang bisa didaftar (`OPEN_BATCHES_PER_LEVEL`), sebisa mungkin satu di jam kerja dan satu di malam atau akhir pekan.
  - Begitu sebuah batch penuh, sistem membuka batch baru di jam mengajar kosong berikutnya, minimal 3 hari dari hari itu.
  - Jam yang sudah dipakai batch lain, kelas privat, atau acara di Google Calendar-mu otomatis dilewati.
- **Event Calendar** berjudul misalnya *Kelas Claude · Pemula B03 · Sesi 2/4 · Prompt yang jelas*.
- **Sesi coba** (Rp250.000): ikut Sesi 1 saja dari batch yang sedang buka, hanya kalau masih ada kursi kosong.
  - Pendaftaran sesi coba ditutup H-1, dan pesertanya tidak mengurangi kuota early-bird.
  - Kalau lanjut, peserta klik **Lanjut paket** di Atur jadwal dan cukup membayar sisanya.
  - Kalau sisanya tidak dibayar dalam 2 jam, bookingnya kembali jadi sesi coba yang sudah lunas.
- **Sesi pengganti:** peserta yang berhalangan memilih **Ganti jadwal**, lalu ikut sesi bernomor sama di batch lain (level sama) yang masih ada kursi.
- **Pindah batch:** sebelum Sesi 1, peserta bisa memindahkan keempat sesinya ke batch lain, gratis.
- **Daftar tunggu:** kalau batch penuh, situs menawarkan batch berikutnya atau daftar tunggu. Kalau ada kursi yang kosong lagi, peserta daftar tunggu otomatis diberi tahu lewat email.
- **Go/no-go:** H-2 sebelum Sesi 1, kalau peserta paket baru 1 orang (batas `MIN_RUN` = 2), peserta otomatis dapat email dengan dua pilihan: pindah ke batch berikutnya, atau naik ke privat dengan tambahan biaya. Kamu juga dapat email berisi link WhatsApp peserta. Hasil cek ini tercatat di kolom *Go/no-go* tab **Batch**.
- **Menutup batch:** ubah kolom *Status* di tab **Batch** jadi `Tutup` (tidak menerima pendaftar baru) atau `Batal`.

### Privat dan custom
- Peserta privat bebas memilih jam mulai tiap 30 menit, 07.00-20.30, di hari apa saja. Syaratnya: 4 jadwal, maksimal 2 per minggu.
- Jam mengajar semi-privat selalu dikosongkan untuk privat. Custom cuma 1 sesi, dan harganya menyusul.
- Peserta bisa memesan paling cepat 24 jam sebelumnya, dan membatalkan atau mengganti jadwal sampai 24 jam sebelumnya.

### Libur
Buat acara **seharian** berjudul `Libur` atau `Cuti` di Google Calendar. Batch baru tidak akan memakai hari itu.

Batch yang **sudah terbuka** tidak berubah otomatis. Contohnya, kalau 25 Desember jatuh di dalam batch yang sudah ada, ubah tanggalnya di tab **Batch** lalu kabari pesertanya.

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
| **Jadwal** | satu baris per kursi per sesi: kode, waktu mulai, level, nomor kursi, nama, status, batch, sesi ke-, tipe (Paket/Coba/Pengganti/Privat) |
| **Batch** | daftar batch: ID, level, judul, jam, 4 tanggal, kapasitas, Status (Buka/Tutup/Batal), Go/no-go |
| **Sesi** | ringkasan otomatis kursi terisi per sesi dan batch |
| **Bukti Bayar** | jawaban Google Form + kolom Status verifikasi (Pending / Valid / Invalid) |

Menu **Kelas Claude** di toolbar Sheet:
- **Konfirmasi lunas (baris terpilih):** pilih baris di tab Booking setelah dana masuk. Script membuat event Google Calendar + Meet untuk tiap sesi dan mengundang peserta. Satu sesi = satu event, dan peserta lain di sesi yang sama ditambahkan sebagai tamu. Sesi yang ditambahkan peserta setelah lunas langsung masuk Calendar.
- **Batalkan pendaftaran:** semua kursinya dilepas dan peserta dikeluarkan dari event.
- **Lepas booking yang lewat batas bayar:** sama dengan trigger otomatis tiap jam.

## Yang bisa kamu ubah

| Apa | Di mana |
|---|---|
| Jam mengajar, jumlah batch terbuka, minimal peserta, judul sesi | `Code.gs` → bagian `KELAS SEMI-PRIVAT (BATCH)`, lalu update deploy (lihat CATATAN.md) |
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

Setiap kali mengubah `app.js`, `i18n.js`, `styles.css`, `config.js`, atau file `*3d.js`, ganti juga angka `?v=...` di `index.html` (misalnya `?v=20261210`). Kalau tidak, browser pengunjung bisa tetap memakai file lama.

### Netlify
Drag folder `claude-class` ke https://app.netlify.com/drop. Kalau pakai Netlify, ganti `SITE_URL` di `Code.gs` dengan URL Netlify-nya.

## Batas gratis
Gmail biasa bisa mengirim sekitar 100 email/hari lewat Apps Script. Satu pendaftaran memakai 2 email (peserta + kamu).
