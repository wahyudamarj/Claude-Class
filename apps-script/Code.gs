/**
 * KELAS CLAUDE · SKILLACTIV · backend booking (Google Apps Script)
 *
 * Kelas semi-privat berjalan per BATCH: satu level, 4 pertemuan seminggu sekali di jam yang sama, maks 4 kursi.
 * Kamu cukup mengisi jam mengajar mingguan (TEACHING_SLOTS). Sistem membuka batch baru otomatis setiap kali
 * batch yang ada penuh, supaya tiap level selalu punya batch yang bisa didaftar.
 * Ada juga sesi coba (Sesi 1 saja), sesi pengganti, pindah batch, waitlist, dan cek go/no-go H-2.
 * Privat & custom tetap bebas memilih jam.
 *
 * Web app:
 *  GET  ?action=info                                          -> kuota early-bird, harga, aturan jadwal
 *  GET  ?action=batches&level=beginner                        -> batch yang bisa didaftar + kursi
 *  GET  ?action=month&ym=2026-12&package=private              -> jam kosong privat/custom sebulan
 *  POST {action:'book'}                                       -> daftar + pilih 1-4 sesi
 *  POST {action:'manage'|'options'|'makeup'|'move'|'upgrade'|'add'|'drop'|'cancel', code, email}
 * Sheet:
 *  Booking = satu baris per pendaftar · Jadwal = satu baris per kursi per sesi · Batch = daftar batch · Sesi = ringkasan kursi terisi
 */

const CONFIG = {
  WHATSAPP: '6287739365816',
  BANK_NAME: 'Bank Mandiri',
  BANK_NUMBER: '1370018399259',
  BANK_HOLDER: 'WAHYU DAMAR JATI',

  CALENDAR_ID: 'primary',
  BUSY_CALENDAR_IDS: ['primary'],             // kalender yang dicek bentrok
  OWNER_EMAIL: '',                            // kosong = email pemilik script
  SITE_URL: 'https://wahyudamarj.github.io/Claude-Class/',
  TIMEZONE: 'Asia/Jakarta',

  // ===== KELAS SEMI-PRIVAT (BATCH) =====
  START_DATE: '2026-12-14',                   // batch paling awal
  // Jam mengajar mingguan. Tiap batch memakai satu jam ini selama 4 minggu berturut-turut.
  // day: 0 = Minggu, 1 = Senin, ... 6 = Sabtu. levels: level yang boleh dibuka di jam itu.
  TEACHING_SLOTS: [
    { day: 1, time: '09:00', levels: ['beginner'] }, { day: 1, time: '19:30', levels: ['beginner'] },
    { day: 2, time: '09:00', levels: ['mid'] }, { day: 2, time: '19:30', levels: ['mid'] },
    { day: 3, time: '09:00', levels: ['beginner'] }, { day: 3, time: '19:30', levels: ['beginner'] },
    { day: 4, time: '09:00', levels: ['mid'] }, { day: 4, time: '19:30', levels: ['mid'] },
    { day: 5, time: '09:00', levels: ['advanced'] }, { day: 5, time: '19:30', levels: ['advanced'] },
    { day: 6, time: '09:00', levels: ['beginner', 'mid', 'advanced'] }, { day: 6, time: '13:00', levels: ['beginner', 'mid', 'advanced'] }, { day: 6, time: '15:30', levels: ['beginner', 'mid', 'advanced'] },
    { day: 0, time: '09:00', levels: ['beginner', 'mid', 'advanced'] }, { day: 0, time: '13:00', levels: ['beginner', 'mid', 'advanced'] }, { day: 0, time: '15:30', levels: ['beginner', 'mid', 'advanced'] },
  ],
  OPEN_BATCHES_PER_LEVEL: 2,                  // tiap level selalu punya minimal 2 batch yang bisa didaftar (diusahakan 1 jam kerja + 1 malam/akhir pekan)
  BATCH_LEAD_DAYS: 3,                         // batch baru paling cepat mulai 3 hari setelah dibuka
  BATCH_SEARCH_WEEKS: 12,                     // cari jam kosong sampai 12 minggu ke depan
  MIN_RUN: 2,                                 // batch jalan kalau minimal 2 peserta paket
  GO_NOGO_HOURS: 48,                          // H-2 sebelum Sesi 1: cek jumlah peserta
  TRIAL_CLOSE_HOURS: 24,                      // pendaftaran sesi coba ditutup H-1
  SESSION_TITLES: {                           // judul sesi (bahasa Inggris), dipakai di email dan judul event Calendar
    beginner: ['Getting to know Claude', 'Clear prompts', 'Files and research', 'Projects and Artifacts'],
    mid: ['Prompts you can reuse', 'Data analysis', 'Connectors', 'Skills'],
    advanced: ['Claude Code', 'MCP, Skills, and subagents', 'Claude API', 'Agents'],
  },
  // Privat & custom: bebas pilih jam di rentang ini, tiap 30 menit, kecuali jam kelas semi-privat
  PRIVATE_FIRST_START: '07:00',
  PRIVATE_LAST_START: '20:30',
  PRIVATE_STEP_MINUTES: 30,
  SESSION_MINUTES: 90,
  BUFFER_MINUTES: 15,                         // jeda dari acara lain di kalendermu
  MIN_LEAD_HOURS: 24,                         // sesi bisa dipesan paling cepat 24 jam sebelumnya
  CANCEL_BEFORE_HOURS: 24,                    // peserta bisa batal/ganti sesi sampai 24 jam sebelumnya
  HOLD_HOURS: 2,                              // batas bayar + kirim bukti. Lewat dari ini tanpa bukti, kursi dilepas
  VERIFY_HOURS: 24,                           // kalau bukti sudah masuk tapi belum kamu tandai Valid dalam 24 jam sejak daftar, kursi dilepas
  SEATS: 4,
  SESSIONS: 4,
  REQUIRE_ALL_SESSIONS: true,                 // privat: peserta wajib memilih semua sesi saat daftar
  MAX_PER_WEEK: 2,                            // privat: maksimal sesi per minggu (Senin-Minggu)
  EARLY_BIRD_QUOTA: 8,
  PRICES: { semi: 250000, semiEarly: 150000, trial: 250000, private: 500000, customMin: 750000, customMax: 1000000 },
  MAX_BOOKINGS_PER_EMAIL_PER_DAY: 3,
  CLASS_NAME: 'Kelas Claude AI · Skillactiv',
  EVENT_PREFIX: 'Kelas Claude',               // event dengan judul ini tidak dihitung "sibuk"
  MEET_LINK: '',                              // dipakai kalau layanan Google Calendar API tidak aktif
};

const SHEET_BOOKING = 'Booking';
const SHEET_SEATS = 'Jadwal';
const SHEET_SUMMARY = 'Sesi';
const SHEET_BATCH = 'Batch';
const SHEET_PROOF = 'Bukti Bayar';
const PROOF_EXTRA = ['Nama terdaftar', 'Paket', 'Total tagihan', 'Status booking', 'Status verifikasi'];
const VERIF = { PENDING: 'Pending', VALID: 'Valid', INVALID: 'Invalid' };
const Q_CODE = 'Kode peserta';
const BOOKING_HEADERS = ['Kode', 'Dibuat', 'Status', 'Paket', 'Level', 'Nama', 'Email', 'WhatsApp', 'Catatan', 'Early-bird', 'Harga per sesi', 'Total', 'Batas bayar', 'Jatah sesi', 'Dikonfirmasi', 'Batch', 'Sudah dibayar'];
const SEAT_HEADERS = ['Kode', 'Mulai', 'Level', 'Kursi', 'Nama', 'Status', 'Batch', 'Sesi ke', 'Tipe'];
const BATCH_HEADERS = ['ID', 'Level', 'No', 'Judul', 'Jam', 'Sesi 1', 'Sesi 2', 'Sesi 3', 'Sesi 4', 'Kapasitas', 'Status', 'Go/no-go', 'Dibuat'];
const BCOL = {}; BATCH_HEADERS.forEach(function (h, i) { BCOL[h] = i + 1; });
const COL = {}; BOOKING_HEADERS.forEach(function (h, i) { COL[h] = i + 1; });
const SCOL = {}; SEAT_HEADERS.forEach(function (h, i) { SCOL[h] = i + 1; });
const ST = { WAIT: 'Menunggu pembayaran', VERIFY: 'Menunggu verifikasi', PAID: 'Lunas', CANCEL: 'Batal', EXPIRED: 'Kedaluwarsa', QUOTE: 'Menunggu penawaran', WAITLIST: 'Daftar tunggu' };
const SEAT_ON = 'Aktif', SEAT_OFF = 'Batal';
const SEAT_TYPE = { PKG: 'Paket', TRIAL: 'Coba', MAKEUP: 'Pengganti', PRIVATE: 'Privat', CUSTOM: 'Custom' };
const PKG = { semi: 'Semi-privat', trial: 'Sesi coba', private: 'Privat', custom: 'Custom' };
const LEVEL = { beginner: 'Pemula', mid: 'Menengah', advanced: 'Lanjutan' };
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

/* ======================= WEB APP ======================= */

function doGet(e) {
  const p = (e && e.parameter) || {};
  try {
    ensureSetup_();
    if (!p.action || p.action === 'info') return json_(info_());
    if (p.action === 'batches') return json_(batchesApi_(p.level));
    if (p.action === 'month') return json_(month_(p.ym, p.package, p.level));
    return json_({ ok: false, error: 'Aksi tidak dikenal.' });
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err), reason: err.reason || '' });
  }
}

function doPost(e) {
  try {
    ensureSetup_();
    const b = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (b.action === 'book') return json_(book_(b));
    if (b.action === 'manage') return json_(manage_(b));
    if (b.action === 'add') return json_(add_(b));
    if (b.action === 'drop') return json_(drop_(b));
    if (b.action === 'cancel') return json_(selfCancel_(b));
    if (b.action === 'options') return json_(options_(b));
    if (b.action === 'makeup') return json_(makeup_(b));
    if (b.action === 'move') return json_(move_(b));
    if (b.action === 'upgrade') return json_(upgrade_(b));
    return json_({ ok: false, error: 'Aksi tidak dikenal.' });
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err), reason: err.reason || '' });
  }
}

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function fixFormats_(b) {
  ['Dibuat', 'Batas bayar', 'Dikonfirmasi'].forEach(function (h) { b.getRange(2, COL[h], 2000, 1).setNumberFormat('dd/MM/yyyy HH:mm'); });
  ['Harga per sesi', 'Total'].forEach(function (h) { b.getRange(2, COL[h], 2000, 1).setNumberFormat('#,##0'); });
  b.getRange(2, COL['Jatah sesi'], 2000, 1).setNumberFormat('0');
}

function ensureSetup_() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('FMT_V2') !== '1' && SpreadsheetApp.getActive().getSheetByName(SHEET_BOOKING)) {
    fixFormats_(sheet_(SHEET_BOOKING)); // perbaikan: kolom Jatah sesi sempat terformat tanggal
    props.setProperty('FMT_V2', '1');
  }
  if (SpreadsheetApp.getActive().getSheetByName(SHEET_BATCH)) return;
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try { if (!SpreadsheetApp.getActive().getSheetByName(SHEET_BATCH)) setup(); } finally { lock.releaseLock(); }
}

/* ======================= INFO + KALENDER ======================= */

function info_() {
  const used = earlyUsed_(bookings_());
  return {
    ok: true,
    earlyBird: { quota: CONFIG.EARLY_BIRD_QUOTA, used: Math.min(used, CONFIG.EARLY_BIRD_QUOTA), left: Math.max(0, CONFIG.EARLY_BIRD_QUOTA - used) },
    prices: CONFIG.PRICES,
    proof: proofBase_(),
    sessionTitles: CONFIG.SESSION_TITLES,
    rules: {
      start: CONFIG.START_DATE, teaching: CONFIG.TEACHING_SLOTS, openPerLevel: CONFIG.OPEN_BATCHES_PER_LEVEL, minRun: CONFIG.MIN_RUN, trialCloseHours: CONFIG.TRIAL_CLOSE_HOURS,
      privateFirst: CONFIG.PRIVATE_FIRST_START, privateLast: CONFIG.PRIVATE_LAST_START, holdHours: CONFIG.HOLD_HOURS, verifyHours: CONFIG.VERIFY_HOURS, perWeek: CONFIG.MAX_PER_WEEK,
      seats: CONFIG.SEATS, sessions: CONFIG.SESSIONS, minutes: CONFIG.SESSION_MINUTES, leadHours: CONFIG.MIN_LEAD_HOURS, cancelHours: CONFIG.CANCEL_BEFORE_HOURS,
    },
  };
}

/** Semua sesi dalam satu bulan untuk paket + level tertentu, lengkap dengan kursi yang sudah terisi. */
function month_(ym, pkg, level) {
  if (pkg !== 'private' && pkg !== 'custom') throw new Error('Untuk kelas semi-privat, pilih batch.');
  checkPkgLevel_(pkg, level);
  const m = /^(\d{4})-(\d{2})$/.exec(String(ym || ''));
  if (!m) throw new Error('Format bulan salah.');
  const y = Number(m[1]), mo = Number(m[2]);
  const first = Utilities.parseDate(m[1] + '-' + m[2] + '-01 00:00', CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm');
  const days = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const end = new Date(first.getTime() + days * 864e5);
  const st = loadState_(first, end);
  const minStart = minStart_();
  const out = [];
  for (let d = 1; d <= days; d++) {
    const ymd = m[1] + '-' + m[2] + '-' + (d < 10 ? '0' : '') + d;
    const slots = daySlots_(ymd, pkg, level, st, minStart);
    if (slots.length) out.push({ date: ymd, slots: slots });
  }
  return { ok: true, ym: ym, days: out };
}

function checkPkgLevel_(pkg, level) {
  if (!PKG[pkg]) throw new Error('Paket tidak dikenal.');
  if (pkg !== 'custom' && !LEVEL[level]) throw new Error('Pilih level dulu.');
}

function minStart_() {
  const lead = new Date(Date.now() + CONFIG.MIN_LEAD_HOURS * 36e5);
  const start = Utilities.parseDate(CONFIG.START_DATE + ' 00:00', CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm');
  return lead > start ? lead : start;
}

function dowOf_(ymd) { const p = ymd.split('-').map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay(); }

/** Jam kelas semi-privat di hari itu. Privat & custom selalu menghindari jam ini. */
function semiTimes_(dow) { return CONFIG.TEACHING_SLOTS.filter(function (t) { return t.day === dow; }).map(function (t) { return t.time; }); }
function hhmm_(min) { return (min < 600 ? '0' : '') + Math.floor(min / 60) + ':' + (min % 60 < 10 ? '0' : '') + (min % 60); }
function minutes_(t) { const p = t.split(':').map(Number); return p[0] * 60 + p[1]; }

/** Privat & custom: semua jam di rentang PRIVATE_*, kecuali jam kelas semi-privat, jadwal sibukmu, dan sesi yang sudah terisi. */
function flexSlots_(ymd, st, minStart) {
  const dow = dowOf_(ymd), dur = CONFIG.SESSION_MINUTES * 6e4, pad = CONFIG.BUFFER_MINUTES * 6e4;
  const reserved = semiTimes_(dow).map(function (t) { return Utilities.parseDate(ymd + ' ' + t, CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm').getTime(); });
  const out = [];
  for (let m = minutes_(CONFIG.PRIVATE_FIRST_START); m <= minutes_(CONFIG.PRIVATE_LAST_START); m += CONFIG.PRIVATE_STEP_MINUTES) {
    const time = hhmm_(m);
    const start = Utilities.parseDate(ymd + ' ' + time, CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm'), k = start.getTime();
    if (start < minStart) continue;
    if (reserved.some(function (r) { return r - pad < k + dur && r + dur + pad > k; })) continue; // jam semi-privat selalu dikosongkan
    if (isBusy_(k, st.busy) || isBusy_(k, st.occ)) continue;
    out.push({ start: iso_(start), time: time, level: '', taken: [], seats: 1, open: true });
  }
  return out;
}

function daySlots_(ymd, pkg, level, st, minStart) { return flexSlots_(ymd, st, minStart); }



function isSeatNo_(v) { return /^\d+$/.test(String(v)); }

function isBusy_(k, busy) {
  const pad = CONFIG.BUFFER_MINUTES * 6e4, s = k - pad, e = k + CONFIG.SESSION_MINUTES * 6e4 + pad;
  for (let i = 0; i < busy.length; i++) if (busy[i][0] < e && busy[i][1] > s) return true;
  return false;
}

function loadState_(from, to, opt) {
  const books = bookings_();
  const live = {};
  books.forEach(function (b) { if (active_(b)) live[b.code] = b; });
  const seats = {};
  seatRows_().forEach(function (r) {
    if (r.status !== SEAT_ON || !live[r.code]) return;
    const k = r.start.getTime();
    (seats[k] = seats[k] || []).push(r);
  });
  const dur = CONFIG.SESSION_MINUTES * 6e4, occ = [], occX = [];
  Object.keys(seats).forEach(function (key) {
    const k = Number(key), iv = [k, k + dur, k];
    occ.push(iv);
    if (seats[key].some(function (r) { return !isSeatNo_(r.kursi); })) occX.push(iv);
  });
  return { books: books, live: live, seats: seats, occ: occ, occX: occX, busy: opt && opt.noBusy ? [] : busy_(new Date(from.getTime() - 864e5), new Date(to.getTime() + 864e5)) };
}

function busy_(from, to) {
  const list = [];
  CONFIG.BUSY_CALENDAR_IDS.forEach(function (id) {
    const cal = id === 'primary' ? CalendarApp.getDefaultCalendar() : CalendarApp.getCalendarById(id);
    if (!cal) return;
    cal.getEvents(from, to).forEach(function (ev) {
      if (ev.isAllDayEvent()) {
        // acara seharian biasanya cuma pengingat; yang berjudul "Libur" atau "Cuti" memblok seluruh hari
        if (/\b(libur|cuti)\b/i.test(String(ev.getTitle()))) list.push([ev.getStartTime().getTime(), ev.getEndTime().getTime()]);
        return;
      }
      if (String(ev.getTitle()).indexOf(CONFIG.EVENT_PREFIX) === 0) return; // event kelas sendiri
      try { if (ev.getMyStatus() === CalendarApp.GuestStatus.NO) return; } catch (e) {}
      list.push([ev.getStartTime().getTime(), ev.getEndTime().getTime()]);
    });
  });
  return list;
}

/* ======================= BOOK ======================= */

function book_(b) {
  if (b.website) throw new Error('Pendaftaran ditolak.');
  const pkg = String(b.package || '');
  const level = String(b.level || '');
  checkPkgLevel_(pkg, level);
  const name = clean_(b.name, 80), email = clean_(b.email, 120).toLowerCase(), wa = clean_(b.whatsapp, 24).replace(/[^\d+]/g, ''), note = clean_(b.note, 800);
  if (name.length < 2) throw new Error('Tulis nama kamu.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new Error('Email-nya belum valid.');
  if (wa.replace(/\D/g, '').length < 9) throw new Error('Nomor WhatsApp-nya belum lengkap.');
  if (pkg === 'custom' && note.length < 5) throw new Error('Ceritakan sedikit topik yang mau dibahas.');
  if (pkg === 'semi' || pkg === 'trial') return bookBatch_(b, pkg, level, name, email, wa, note);
  const need = pkg === 'custom' ? 1 : CONFIG.SESSIONS;
  const picks = Array.isArray(b.sessions) ? b.sessions : [];
  if (picks.length < 1 || picks.length > need || (CONFIG.REQUIRE_ALL_SESSIONS && picks.length !== need)) throw reason_('Pilih ' + need + ' jadwal dulu (baru ' + picks.length + ').', 'need');

  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  let res, mail;
  try {
    const now = new Date();
    const st = stateFor_(picks);
    const recent = st.books.filter(function (r) { return r.email === email && now - r.created < 864e5; }).length;
    if (recent >= CONFIG.MAX_BOOKINGS_PER_EMAIL_PER_DAY) throw new Error('Pendaftaran dari email ini sudah banyak hari ini. Hubungi kami lewat WhatsApp, ya.');
    const sessions = validatePicks_(picks, pkg, level, st, []);
    const code = newCode_(st.books);
    let early = false, per = '', total = '', status, payBy = '';
    if (pkg === 'semi') { early = earlyUsed_(st.books) < CONFIG.EARLY_BIRD_QUOTA; per = early ? CONFIG.PRICES.semiEarly : CONFIG.PRICES.semi; }
    if (pkg === 'private') per = CONFIG.PRICES.private;
    if (pkg === 'custom') status = ST.QUOTE;
    else { total = per * CONFIG.SESSIONS; status = ST.WAIT; payBy = new Date(now.getTime() + CONFIG.HOLD_HOURS * 36e5); }
    const credits = pkg === 'custom' ? 1 : CONFIG.SESSIONS;
    sheet_(SHEET_BOOKING).appendRow([code, now, status, PKG[pkg], LEVEL[level] || '', name, email, "'" + wa, note, early, per, total, payBy, credits, '', '', 0]);
    appendSeats_(code, level, name, sessions.map(function (x) { return { start: x.start, kursi: x.kursi, batch: '', n: '', type: pkg === 'private' ? SEAT_TYPE.PRIVATE : SEAT_TYPE.CUSTOM }; }));
    res = { ok: true, code: code, status: status === ST.WAIT ? 'pending' : 'quote', package: pkg, level: level, earlyBird: early, perSession: per || 0, total: total || 0,
      deadline: payBy ? iso_(payBy) : '', credits: credits, sessions: sessions.map(pickOut_), proofUrl: status === ST.WAIT ? proofUrl_(code) : '' };
    mail = { code: code, name: name, email: email, wa: wa, note: note, pkg: pkg, level: level, per: per, total: total, payBy: payBy, early: early, status: status, sessions: sessions, credits: credits };
  } finally { lock.releaseLock(); }
  try { mailBooking_(mail); } catch (err) { console.error('email gagal', err); }
  return res;
}

function stateFor_(picks) {
  const times = picks.map(function (p) { return new Date(p.start).getTime(); }).filter(function (t) { return !isNaN(t); });
  const lo = times.length ? Math.min.apply(null, times) : Date.now(), hi = times.length ? Math.max.apply(null, times) : Date.now();
  return loadState_(new Date(lo - 864e5), new Date(hi + 864e5));
}

function validatePicks_(picks, pkg, level, st, existing) {
  const minStart = minStart_(), seen = {};
  existing.forEach(function (k) { seen[k] = 1; });
  const out = picks.map(function (p) {
    const start = new Date(p.start);
    if (isNaN(start)) throw new Error('Jadwal tidak valid.');
    const k = start.getTime();
    if (seen[k]) throw reason_('Sesi ' + fmt_(start) + ' sudah kamu pilih.', 'slot');
    seen[k] = 1;
    const ymd = Utilities.formatDate(start, CONFIG.TIMEZONE, 'yyyy-MM-dd');
    const slot = daySlots_(ymd, pkg, level, st, minStart).filter(function (s) { return s.open && new Date(s.start).getTime() === k; })[0];
    if (!slot) throw reason_('Sesi ' + fmt_(start) + ' sudah tidak tersedia. Pilih jadwal lain, ya.', 'slot');
    let kursi;
    if (pkg === 'semi') {
      kursi = Number(p.seat);
      if (!(kursi >= 1 && kursi <= CONFIG.SEATS)) throw new Error('Pilih kursi dulu.');
      if (slot.taken.indexOf(kursi) >= 0) throw reason_('Kursi ' + kursi + ' di sesi ' + fmt_(start) + ' baru saja diambil orang. Pilih kursi lain, ya.', 'slot');
    } else kursi = pkg === 'private' ? 'Privat' : 'Custom';
    return { start: start, kursi: kursi };
  });
  checkWeekly_(out.map(function (x) { return x.start; }).concat(existing.map(function (k) { return new Date(k); })));
  if (pkg !== 'semi') {
    const dur = CONFIG.SESSION_MINUTES * 6e4;
    out.sort(function (a, b) { return a.start - b.start; });
    for (let i = 1; i < out.length; i++) if (out[i].start.getTime() < out[i - 1].start.getTime() + dur) throw reason_('Sesi ' + fmt_(out[i].start) + ' bertumpuk dengan sesi lain yang kamu pilih.', 'slot');
  }
  return out;
}

/** Senin (yyyy-MM-dd) dari minggu tanggal itu, zona WIB. */
function weekOf_(d) {
  const ymd = Utilities.formatDate(d, CONFIG.TIMEZONE, 'yyyy-MM-dd'), p = ymd.split('-').map(Number);
  const t = Date.UTC(p[0], p[1] - 1, p[2]), dow = new Date(t).getUTCDay();
  return new Date(t - ((dow + 6) % 7) * 864e5).toISOString().slice(0, 10);
}
function checkWeekly_(dates) {
  const n = {};
  dates.forEach(function (d) { const w = weekOf_(d); n[w] = (n[w] || 0) + 1; });
  Object.keys(n).forEach(function (w) {
    if (n[w] > CONFIG.MAX_PER_WEEK) throw reason_('Maksimal ' + CONFIG.MAX_PER_WEEK + ' sesi dalam satu minggu (Senin-Minggu). Minggu yang mulai ' + w + ' sudah ' + n[w] + ' sesi.', 'week');
  });
}

function appendSeats_(code, level, name, sessions) {
  const sh = sheet_(SHEET_SEATS);
  sessions.forEach(function (s) { sh.appendRow([code, s.start, LEVEL[level] || '', s.kursi, name, SEAT_ON, s.batch || '', s.n || '', s.type || '']); });
}

function pickOut_(s) { return { start: iso_(s.start), seat: s.kursi }; }

/* ======================= BATCH SEMI-PRIVAT ======================= */

function sessionTitle_(level, n) { return (CONFIG.SESSION_TITLES[level] || [])[n - 1] || ('Sesi ' + n); }
function partOfDay_(time) { const h = Number(String(time).slice(0, 2)); return h < 11 ? 'pagi' : h < 15 ? 'siang' : h < 18 ? 'sore' : 'malam'; }
/** 'day' = jam kerja (Senin-Jumat sebelum 17.00), 'evening' = malam hari kerja, 'weekend' = Sabtu/Minggu. */
function bucket_(d) {
  const p = Utilities.formatDate(d, CONFIG.TIMEZONE, 'u|HH').split('|'), dow = Number(p[0]) % 7, h = Number(p[1]);
  return dow === 0 || dow === 6 ? 'weekend' : h < 17 ? 'day' : 'evening';
}

function batches_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_BATCH);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, BATCH_HEADERS.length).getValues().map(function (v, i) {
    const g = function (h) { return v[BCOL[h] - 1]; };
    const sessions = ['Sesi 1', 'Sesi 2', 'Sesi 3', 'Sesi 4'].map(g).filter(function (x) { return x !== '' && x != null; }).map(toDate_);
    return { row: i + 2, id: String(g('ID')).trim(), level: keyOf_(LEVEL, String(g('Level')).trim()), no: num_(g('No')), title: String(g('Judul')), slot: String(g('Jam')),
      sessions: sessions, capacity: num_(g('Kapasitas')) || CONFIG.SEATS, status: String(g('Status') || 'Buka').trim(), gonogo: String(g('Go/no-go') || '') };
  }).filter(function (b) { return b.id && b.level && b.sessions.length === CONFIG.SESSIONS && !b.sessions.some(isNaN); });
}
function batchClosed_(b) { return /^(tutup|batal)$/i.test(b.status); }
function batchById_(id) { return batches_().filter(function (x) { return x.id === String(id); })[0]; }

/** Kondisi kursi sebuah batch. Kursi paket harus kosong di keempat sesi; kursi sesi coba cukup kosong di Sesi 1. */
function batchView_(b, st) {
  const now = Date.now();
  const all = []; for (let i = 1; i <= b.capacity; i++) all.push(i);
  const sess = b.sessions.map(function (s, i) {
    const rows = (st.seats[s.getTime()] || []).filter(function (r) { return r.batch === b.id && isSeatNo_(r.kursi); });
    return { start: iso_(s), n: i + 1, title: sessionTitle_(b.level, i + 1), rows: rows,
      taken: rows.map(function (r) { return Number(r.kursi); }),
      held: rows.filter(function (r) { const bk = st.live[r.code]; return bk && bk.status !== ST.PAID; }).map(function (r) { return Number(r.kursi); }) };
  });
  const pkgFree = all.filter(function (n) { return sess.every(function (x) { return x.taken.indexOf(n) < 0; }); });
  const trialFree = all.filter(function (n) { return sess[0].taken.indexOf(n) < 0; });
  const start1 = b.sessions[0].getTime(), closed = batchClosed_(b);
  const pk = {}; sess[0].rows.forEach(function (r) { if (r.type === SEAT_TYPE.PKG) pk[r.code] = 1; });
  return {
    id: b.id, title: b.title, no: b.no, level: b.level, slot: b.slot, bucket: bucket_(b.sessions[0]), seats: b.capacity,
    sessions: sess.map(function (x) { return { start: x.start, n: x.n, title: x.title, taken: x.taken, held: x.held }; }),
    pkgFree: pkgFree, trialFree: trialFree, packages: Object.keys(pk),
    canPackage: !closed && start1 - now >= CONFIG.MIN_LEAD_HOURS * 36e5 && pkgFree.length > 0,
    canTrial: !closed && start1 - now >= CONFIG.TRIAL_CLOSE_HOURS * 36e5 && trialFree.length > 0,
    started: start1 <= now, ended: b.sessions[CONFIG.SESSIONS - 1].getTime() + CONFIG.SESSION_MINUTES * 6e4 < now, closed: closed, _sess: sess,
  };
}
function batchState_() { const now = new Date(); return loadState_(new Date(now.getTime() - 7 * 864e5), new Date(now.getTime() + (CONFIG.BATCH_SEARCH_WEEKS + 6) * 7 * 864e5), { noBusy: true }); }

/** Pastikan tiap level punya cukup batch yang bisa didaftar. Batch baru memakai jam mengajar kosong berikutnya. */
function ensureOpenBatches_() {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  const made = [];
  try {
    const now = new Date();
    const end = new Date(now.getTime() + (CONFIG.BATCH_SEARCH_WEEKS + 5) * 7 * 864e5);
    let st = null, busy = null;
    Object.keys(LEVEL).forEach(function (level) {
      for (let guard = 0; guard < CONFIG.OPEN_BATCHES_PER_LEVEL + 1; guard++) {
        st = st || batchState_();
        const open = batches_().filter(function (b) { return b.level === level; }).map(function (b) { return batchView_(b, st); }).filter(function (v) { return v.canPackage; });
        if (open.length >= CONFIG.OPEN_BATCHES_PER_LEVEL) break;
        busy = busy || busy_(now, end);
        const id = createBatch_(level, st, busy, open.map(function (v) { return v.bucket; }));
        if (!id) break;
        made.push(id);
      }
    });
  } finally { lock.releaseLock(); }
  return made;
}

function createBatch_(level, st, busy, haveBuckets) {
  const dur = CONFIG.SESSION_MINUTES * 6e4, week = 7 * 864e5;
  const all = batches_();
  const used = [];
  all.forEach(function (b) { if (!/^batal$/i.test(b.status)) b.sessions.forEach(function (s) { used.push([s.getTime(), s.getTime() + dur]); }); });
  const start = Utilities.parseDate(CONFIG.START_DATE + ' 00:00', CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm').getTime();
  const from = Math.max(Date.now() + CONFIG.BATCH_LEAD_DAYS * 864e5, start);
  const cands = [];
  for (let d = 0; d < CONFIG.BATCH_SEARCH_WEEKS * 7 && cands.length < 60; d++) {
    const day = new Date(from + d * 864e5), ymd = Utilities.formatDate(day, CONFIG.TIMEZONE, 'yyyy-MM-dd'), dow = dowOf_(ymd);
    CONFIG.TEACHING_SLOTS.forEach(function (sl) {
      if (sl.day !== dow || sl.levels.indexOf(level) < 0) return;
      const s1 = Utilities.parseDate(ymd + ' ' + sl.time, CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm').getTime();
      if (s1 < from) return;
      const dates = []; for (let k = 0; k < CONFIG.SESSIONS; k++) dates.push(s1 + k * week);
      if (dates.every(function (t) { return !isBusy_(t, busy) && !isBusy_(t, st.occ) && !isBusy_(t, used); })) cands.push({ dates: dates, time: sl.time, dow: dow, bucket: bucket_(new Date(s1)) });
    });
  }
  if (!cands.length) return null;
  // variasi: kalau batch yang buka sudah ada yang jam kerja, cari malam/akhir pekan, dan sebaliknya
  const hasDay = haveBuckets.indexOf('day') >= 0, hasOther = haveBuckets.some(function (x) { return x !== 'day'; });
  let pick = cands[0];
  if (hasDay && !hasOther) pick = cands.filter(function (c) { return c.bucket !== 'day'; })[0] || pick;
  else if (hasOther && !hasDay) pick = cands.filter(function (c) { return c.bucket === 'day'; })[0] || pick;
  const no = all.filter(function (b) { return b.level === level; }).reduce(function (m, b) { return Math.max(m, b.no); }, 0) + 1;
  const id = LEVEL[level].toUpperCase() + '-B' + pad2_(no);
  const title = LEVEL[level] + ' · Batch ' + pad2_(no) + ' · ' + HARI[pick.dow] + ' ' + partOfDay_(pick.time);
  sheet_(SHEET_BATCH).appendRow([id, LEVEL[level], no, title, HARI[pick.dow] + ' ' + pick.time.replace(':', '.')]
    .concat(pick.dates.map(function (t) { return new Date(t); })).concat([CONFIG.SEATS, 'Buka', '', new Date()]));
  return id;
}

/** Daftar batch sebuah level untuk situs: yang bisa didaftar, plus yang penuh (dengan saran batch berikutnya). */
function batchesApi_(level) {
  if (!LEVEL[level]) throw new Error('Pilih level dulu.');
  ensureOpenBatches_();
  const st = batchState_();
  const views = batches_().filter(function (b) { return b.level === level; }).map(function (b) { return batchView_(b, st); })
    .filter(function (v) { return !v.ended && !v.closed && !v.started; })
    .sort(function (a, b) { return new Date(a.sessions[0].start) - new Date(b.sessions[0].start); });
  const out = views.slice(0, 6).map(function (v) {
    const next = v.canPackage ? null : views.filter(function (x) { return x.canPackage && new Date(x.sessions[0].start) >= new Date(v.sessions[0].start); })[0] || views.filter(function (x) { return x.canPackage; })[0];
    return { id: v.id, title: v.title, no: v.no, level: v.level, slot: v.slot, bucket: v.bucket, seats: v.seats, sessions: v.sessions,
      seatsLeft: v.pkgFree.length, pkgFree: v.pkgFree, trialFree: v.trialFree, canPackage: v.canPackage, canTrial: v.canTrial,
      next: next ? { id: next.id, title: next.title, start: next.sessions[0].start } : null };
  });
  return { ok: true, level: level, batches: out };
}

function bookBatch_(b, pkg, level, name, email, wa, note) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  let res, mail;
  try {
    const now = new Date(), st = batchState_();
    const recent = st.books.filter(function (r) { return r.email === email && now - r.created < 864e5; }).length;
    if (recent >= CONFIG.MAX_BOOKINGS_PER_EMAIL_PER_DAY) throw new Error('Pendaftaran dari email ini sudah banyak hari ini. Hubungi kami lewat WhatsApp, ya.');
    const bt = batchById_(b.batch);
    if (!bt || bt.level !== level) throw reason_('Batch itu tidak ditemukan. Muat ulang halamannya, ya.', 'slot');
    const v = batchView_(bt, st), code = newCode_(st.books);
    if (b.waitlist) {
      if (pkg !== 'semi') throw new Error('Daftar tunggu hanya untuk paket 4 sesi.');
      sheet_(SHEET_BOOKING).appendRow([code, now, ST.WAITLIST, PKG.semi, LEVEL[level], name, email, "'" + wa, note, false, '', '', '', CONFIG.SESSIONS, '', bt.id, 0]);
      res = { ok: true, code: code, status: 'waitlist', package: pkg, level: level, batch: { id: bt.id, title: bt.title }, sessions: [] };
      mail = { code: code, name: name, email: email, wa: wa, note: note, pkg: pkg, level: level, status: ST.WAITLIST, sessions: [], batchTitle: bt.title };
    } else {
      const seat = Number(b.seat);
      let per, early = false, credits, ns, type;
      if (pkg === 'semi') {
        if (!v.canPackage) throw reason_('Batch ini sudah penuh atau sudah tutup. Pilih batch lain, ya.', 'full');
        if (v.pkgFree.indexOf(seat) < 0) throw reason_('Kursi ' + seat + ' baru saja diambil orang. Pilih kursi lain, ya.', 'slot');
        early = earlyUsed_(st.books) < CONFIG.EARLY_BIRD_QUOTA; per = early ? CONFIG.PRICES.semiEarly : CONFIG.PRICES.semi;
        credits = CONFIG.SESSIONS; ns = [1, 2, 3, 4]; type = SEAT_TYPE.PKG;
      } else {
        if (!v.canTrial) throw reason_('Sesi coba untuk batch ini sudah ditutup. Pilih batch lain, ya.', 'full');
        if (v.trialFree.indexOf(seat) < 0) throw reason_('Kursi ' + seat + ' baru saja diambil orang. Pilih kursi lain, ya.', 'slot');
        per = CONFIG.PRICES.trial; credits = 1; ns = [1]; type = SEAT_TYPE.TRIAL;
      }
      const total = pkg === 'semi' ? per * CONFIG.SESSIONS : per;
      const payBy = new Date(now.getTime() + CONFIG.HOLD_HOURS * 36e5);
      sheet_(SHEET_BOOKING).appendRow([code, now, ST.WAIT, PKG[pkg], LEVEL[level], name, email, "'" + wa, note, early, per, total, payBy, credits, '', bt.id, 0]);
      const seats = ns.map(function (n) { return { start: bt.sessions[n - 1], kursi: seat, batch: bt.id, n: n, type: type, level: LEVEL[level], levelKey: level }; });
      appendSeats_(code, level, name, seats);
      res = { ok: true, code: code, status: 'pending', package: pkg, level: level, batch: { id: bt.id, title: bt.title }, earlyBird: early, perSession: per, total: total,
        deadline: iso_(payBy), credits: credits, proofUrl: proofUrl_(code),
        sessions: seats.map(function (x) { return { start: iso_(x.start), seat: seat, n: x.n, title: sessionTitle_(level, x.n) }; }) };
      mail = { code: code, name: name, email: email, wa: wa, note: note, pkg: pkg, level: level, per: per, total: total, payBy: payBy, early: early, status: ST.WAIT, sessions: seats, batchTitle: bt.title };
    }
  } finally { lock.releaseLock(); }
  try { ensureOpenBatches_(); } catch (err) { console.error(err); }
  try { mailBooking_(mail); } catch (err) { console.error('email gagal', err); }
  return res;
}

/** Pilihan untuk peserta di Atur jadwal: sesi pengganti per nomor sesi, dan batch tujuan kalau mau pindah. */
function options_(b) {
  const r = findBooking_(b), pkg = keyOf_(PKG, r.paket), level = keyOf_(LEVEL, r.level);
  if (!r.batch) return { ok: true, makeup: {}, move: [] };
  const st = batchState_(), now = Date.now(), lead = CONFIG.MIN_LEAD_HOURS * 36e5;
  const mine = mySessions_(r.code), myStarts = mine.map(function (s) { return s.start.getTime(); });
  const views = batches_().filter(function (x) { return x.level === level && !batchClosed_(x); }).map(function (x) { return batchView_(x, st); });
  const makeup = {};
  mine.forEach(function (s) {
    if (!s.n || !s.batch) return;
    makeup[s.n] = views.filter(function (v) { return v.id !== s.batch; }).map(function (v) {
      const x = v._sess[s.n - 1], t = new Date(x.start).getTime();
      if (t - now < lead || myStarts.indexOf(t) >= 0 || x.taken.length >= v.seats) return null;
      return { batch: v.id, title: v.title, start: x.start, n: s.n, free: v.seats - x.taken.length };
    }).filter(Boolean).sort(function (a, c) { return new Date(a.start) - new Date(c.start); }).slice(0, 6);
  });
  const myBt = batchById_(r.batch);
  const canMove = pkg === 'semi' && active_(r) && myBt && myBt.sessions[0].getTime() - now >= lead;
  const move = canMove ? views.filter(function (v) { return v.id !== r.batch && v.canPackage; }).map(function (v) {
    return { batch: v.id, title: v.title, start: v.sessions[0].start, free: v.pkgFree.length };
  }) : [];
  return { ok: true, makeup: makeup, move: move };
}

/** Ikut sesi bernomor sama di batch lain (sesi pengganti). Kursi lama dilepas kalau sesinya belum lewat. */
function makeup_(b) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  let r, added, freed = null;
  try {
    r = findBooking_(b);
    if (r.status !== ST.PAID && !active_(r)) throw new Error('Pendaftaran ini sudah tidak aktif.');
    const n = Number(b.n), level = keyOf_(LEVEL, r.level), now = Date.now();
    const mine = mySessions_(r.code).filter(function (s) { return s.n === n && s.batch; }).pop();
    if (!mine) throw new Error('Sesi itu tidak ada di jadwalmu.');
    const bt = batchById_(b.batch);
    if (!bt || bt.level !== level || bt.id === mine.batch) throw reason_('Batch tujuan tidak valid.', 'slot');
    const st = batchState_(), v = batchView_(bt, st), x = v._sess[n - 1], t = new Date(x.start).getTime();
    if (t - now < CONFIG.MIN_LEAD_HOURS * 36e5) throw reason_('Sesi pengganti itu sudah terlalu dekat. Pilih yang lain, ya.', 'slot');
    const free = []; for (let i = 1; i <= v.seats; i++) if (x.taken.indexOf(i) < 0) free.push(i);
    if (!free.length) throw reason_('Sesi itu baru saja penuh. Pilih yang lain, ya.', 'slot');
    if (mine.start.getTime() > now) {
      if (mine.start.getTime() - now < CONFIG.CANCEL_BEFORE_HOURS * 36e5) throw new Error('Sesimu kurang dari ' + CONFIG.CANCEL_BEFORE_HOURS + ' jam lagi. Chat kami lewat WhatsApp, ya.');
      sheet_(SHEET_SEATS).getRange(mine.row, SCOL['Status']).setValue(SEAT_OFF);
      if (r.status === ST.PAID) detach_(r, mine.start);
      freed = mine.batch;
    }
    const seat = free.indexOf(Number(mine.kursi)) >= 0 ? Number(mine.kursi) : free[0];
    added = { start: bt.sessions[n - 1], kursi: seat, batch: bt.id, n: n, type: SEAT_TYPE.MAKEUP, level: r.level };
    appendSeats_(r.code, level, r.nama, [added]);
    if (r.status === ST.PAID) attach_(r, added.start, added);
  } finally { lock.releaseLock(); }
  if (freed) notifyWaitlist_(freed);
  try { sendMail_(r.email, 'Sesi pengganti tersimpan · ' + r.code, '<p>Halo ' + esc_(r.nama) + ',</p><p>Sesi penggantimu sudah tercatat:</p>' + schedHtml_([added]) + (r.status === ST.PAID ? '<p>Undangan Google Calendar-nya sudah kami kirim.</p>' : '') + footer_()); } catch (err) { console.error(err); }
  return manageOut_(bookingAt_(r.row));
}

/** Pindah seluruh paket ke batch lain dengan level yang sama (sebelum Sesi 1 dimulai). */
function move_(b) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  let r, oldBatch, added;
  try {
    r = findBooking_(b);
    if (keyOf_(PKG, r.paket) !== 'semi' || !active_(r)) throw new Error('Pindah batch hanya untuk paket 4 sesi yang masih aktif.');
    const level = keyOf_(LEVEL, r.level), now = Date.now();
    const myBt = batchById_(r.batch);
    if (!myBt || myBt.sessions[0].getTime() - now < CONFIG.MIN_LEAD_HOURS * 36e5) throw new Error('Batch-mu sudah mulai atau terlalu dekat. Chat kami lewat WhatsApp, ya.');
    const bt = batchById_(b.batch);
    if (!bt || bt.level !== level || bt.id === r.batch) throw reason_('Batch tujuan tidak valid.', 'slot');
    const v = batchView_(bt, batchState_());
    if (!v.canPackage) throw reason_('Batch tujuan sudah penuh. Pilih yang lain, ya.', 'full');
    const mine = mySessions_(r.code);
    const seat = v.pkgFree.indexOf(Number((mine[0] || {}).kursi)) >= 0 ? Number(mine[0].kursi) : v.pkgFree[0];
    mine.forEach(function (s) { sheet_(SHEET_SEATS).getRange(s.row, SCOL['Status']).setValue(SEAT_OFF); if (r.status === ST.PAID) detach_(r, s.start); });
    added = bt.sessions.map(function (s, i) { return { start: s, kursi: seat, batch: bt.id, n: i + 1, type: SEAT_TYPE.PKG, level: r.level }; });
    appendSeats_(r.code, level, r.nama, added);
    sheet_(SHEET_BOOKING).getRange(r.row, COL['Batch']).setValue(bt.id);
    if (r.status === ST.PAID) added.forEach(function (s) { attach_(r, s.start, s); });
    oldBatch = r.batch;
  } finally { lock.releaseLock(); }
  notifyWaitlist_(oldBatch);
  try { ensureOpenBatches_(); } catch (err) { console.error(err); }
  try { sendMail_(r.email, 'Pindah batch berhasil · ' + r.code, '<p>Halo ' + esc_(r.nama) + ',</p><p>Kamu sudah pindah ke batch baru. Jadwalmu sekarang:</p>' + schedHtml_(added) + footer_()); } catch (err) { console.error(err); }
  return manageOut_(bookingAt_(r.row));
}

/** Sesi coba -> paket 4 sesi di batch yang sama. Biaya sesi coba yang sudah dibayar dihitung sebagai bagian paket. */
function upgrade_(b) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  let r, out;
  try {
    r = findBooking_(b);
    if (keyOf_(PKG, r.paket) !== 'trial' || (r.status !== ST.PAID && !active_(r))) throw new Error('Lanjut paket hanya untuk sesi coba yang masih aktif.');
    const level = keyOf_(LEVEL, r.level), bt = batchById_(r.batch), now = new Date();
    if (!bt || bt.sessions[1].getTime() - now.getTime() < CONFIG.MIN_LEAD_HOURS * 36e5) throw new Error('Sesi 2 batch ini sudah terlalu dekat. Chat kami lewat WhatsApp, ya.');
    const st = batchState_(), v = batchView_(bt, st);
    const mine = mySessions_(r.code).filter(function (s) { return s.batch === bt.id && s.n === 1; })[0];
    const later = v._sess.slice(1);
    const freeLater = []; for (let i = 1; i <= v.seats; i++) if (later.every(function (x) { return x.taken.indexOf(i) < 0; })) freeLater.push(i);
    if (!freeLater.length) throw reason_('Sesi 2-4 batch ini sudah penuh. Chat kami lewat WhatsApp, nanti kami bantu cari batch lain.', 'full');
    const seat = mine && freeLater.indexOf(Number(mine.kursi)) >= 0 ? Number(mine.kursi) : freeLater[0];
    const early = earlyUsed_(st.books) < CONFIG.EARLY_BIRD_QUOTA, per = early ? CONFIG.PRICES.semiEarly : CONFIG.PRICES.semi, total = per * CONFIG.SESSIONS;
    const sh = sheet_(SHEET_BOOKING), payBy = new Date(now.getTime() + CONFIG.HOLD_HOURS * 36e5);
    sh.getRange(r.row, COL['Paket']).setValue(PKG.semi);
    sh.getRange(r.row, COL['Early-bird']).setValue(early);
    sh.getRange(r.row, COL['Harga per sesi']).setValue(per);
    sh.getRange(r.row, COL['Total']).setValue(total);
    sh.getRange(r.row, COL['Jatah sesi']).setValue(CONFIG.SESSIONS);
    sh.getRange(r.row, COL['Status']).setValue(ST.WAIT);
    sh.getRange(r.row, COL['Batas bayar']).setValue(payBy);
    sh.getRange(r.row, COL['Dikonfirmasi']).setValue('');
    const added = [2, 3, 4].map(function (n) { return { start: bt.sessions[n - 1], kursi: seat, batch: bt.id, n: n, type: SEAT_TYPE.PKG, level: r.level }; });
    appendSeats_(r.code, level, r.nama, added);
    out = manageOut_(bookingAt_(r.row));
    try {
      sendMail_(r.email, 'Lanjut paket 4 sesi · ' + r.code, '<p>Halo ' + esc_(r.nama) + ',</p><p>Kursimu di sesi 2-4 <b>' + esc_(bt.title) + '</b> sudah kami tahan sampai <b>' + fmt_(payBy) + '</b>.</p>' +
        '<p>Total paket ' + rp_(total) + ', sudah dibayar ' + rp_(r.paid) + ', <b>sisa ' + rp_(total - r.paid) + '</b>. Transfer ke ' + esc_(CONFIG.BANK_NAME) + ' ' + esc_(CONFIG.BANK_NUMBER) + ' a.n. ' + esc_(CONFIG.BANK_HOLDER) +
        ', lalu isi form bukti pembayaran:<br><a href="' + proofUrl_(r.code) + '">' + proofUrl_(r.code) + '</a></p>' + schedHtml_(added) + footer_());
    } catch (err) { console.error(err); }
  } finally { lock.releaseLock(); }
  try { ensureOpenBatches_(); } catch (err) { console.error(err); }
  return out;
}

/** Lanjut paket tidak dibayar sampai batas waktu: kembali jadi sesi coba yang sudah lunas, kursi sesi 2-4 dilepas. */
function revertUpgrade_(r) {
  mySessions_(r.code).forEach(function (s) { if (s.n > 1) sheet_(SHEET_SEATS).getRange(s.row, SCOL['Status']).setValue(SEAT_OFF); });
  const sh = sheet_(SHEET_BOOKING);
  sh.getRange(r.row, COL['Paket']).setValue(PKG.trial);
  sh.getRange(r.row, COL['Early-bird']).setValue(false);
  sh.getRange(r.row, COL['Harga per sesi']).setValue(r.paid);
  sh.getRange(r.row, COL['Total']).setValue(r.paid);
  sh.getRange(r.row, COL['Jatah sesi']).setValue(1);
  sh.getRange(r.row, COL['Status']).setValue(ST.PAID);
  sh.getRange(r.row, COL['Dikonfirmasi']).setValue(new Date());
  if (r.batch) notifyWaitlist_(r.batch);
}

/** H-2 sebelum Sesi 1: kalau peserta paket kurang dari MIN_RUN, kirim pilihan ke peserta dan kabari kamu. */
function goNoGo_() {
  const now = Date.now(), st = batchState_(), sh = sheet_(SHEET_BATCH);
  batches_().forEach(function (bt) {
    if (batchClosed_(bt) || bt.gonogo) return;
    const left = bt.sessions[0].getTime() - now;
    if (left <= 0 || left > CONFIG.GO_NOGO_HOURS * 36e5) return;
    const v = batchView_(bt, st), codes = v.packages;
    if (codes.length >= CONFIG.MIN_RUN) { sh.getRange(bt.row, BCOL['Go/no-go']).setValue('Jalan (' + codes.length + ' peserta)'); return; }
    if (!codes.length) return; // belum ada peserta: dicek lagi di putaran berikutnya
    sh.getRange(bt.row, BCOL['Go/no-go']).setValue('Kurang peserta (' + codes.length + '), email terkirim');
    codes.forEach(function (c) {
      const r = st.live[c]; if (!r) return;
      const extra = Math.max(0, CONFIG.PRICES.private * CONFIG.SESSIONS - r.total);
      try {
        sendMail_(r.email, 'Soal ' + bt.title + ': ada dua pilihan untukmu',
          '<p>Halo ' + esc_(r.nama) + ',</p><p>Sampai H-2, <b>' + esc_(bt.title) + '</b> baru terisi ' + codes.length + ' peserta, sedangkan batch jalan minimal ' + CONFIG.MIN_RUN + ' orang. Kamu bisa pilih:</p>' +
          '<p>1. <b>Pindah ke batch berikutnya</b> dengan level yang sama, tanpa biaya. Buka ' + manageLink_() + ', masukkan kode ' + r.code + ', lalu pilih Pindah batch.<br>' +
          '2. <b>Naik ke privat</b> di jadwal yang sama dengan tambahan ' + rp_(extra) + '. Balas lewat WhatsApp ' + waText_() + '.</p><p>Kami tunggu kabarmu, ya.</p>' + footer_());
      } catch (err) { console.error(err); }
    });
    try {
      sendMail_(ownerEmail_(), '[Go/no-go] ' + bt.title + ' baru ' + codes.length + ' peserta',
        '<p>Peserta sudah diberi pilihan: pindah batch atau naik ke privat.</p><p>' + codes.map(function (c) { const r = st.live[c]; return r ? esc_(r.nama) + ' · ' + c + ' · <a href="https://wa.me/' + String(r.wa).replace(/\D/g, '').replace(/^0/, '62') + '">WhatsApp</a>' : c; }).join('<br>') + '</p>');
    } catch (err) { console.error(err); }
  });
}

/** Ada kursi kosong lagi di sebuah batch: kabari peserta daftar tunggu batch itu. */
function notifyWaitlist_(batchId) {
  if (!batchId) return;
  try {
    const bt = batchById_(batchId); if (!bt) return;
    const v = batchView_(bt, batchState_());
    if (!v.canPackage) return;
    bookings_().filter(function (r) { return r.status === ST.WAITLIST && r.batch === batchId; }).forEach(function (r) {
      sendMail_(r.email, 'Ada kursi kosong di ' + bt.title,
        '<p>Halo ' + esc_(r.nama) + ',</p><p>Kursi di <b>' + esc_(bt.title) + '</b> baru saja kosong (' + v.pkgFree.length + ' kursi). Siapa cepat dia dapat: daftar di ' + (CONFIG.SITE_URL ? '<a href="' + CONFIG.SITE_URL + '#daftar">' + CONFIG.SITE_URL + '</a>' : 'situs kami') + '.</p>' + footer_());
    });
  } catch (err) { console.error('waitlist', err); }
}

/* ======================= ATUR JADWAL (PESERTA) ======================= */

function findBooking_(b) {
  const code = clean_(b.code, 20).toUpperCase(), email = clean_(b.email, 120).toLowerCase();
  const r = bookings_().filter(function (x) { return x.code === code && x.email === email; })[0];
  if (!r) throw reason_('Kode dan email-nya nggak cocok. Cek lagi email pendaftaranmu.', 'auth');
  return r;
}

function mySessions_(code) {
  return seatRows_().filter(function (s) { return s.code === code && s.status === SEAT_ON; }).sort(function (a, b) { return a.start - b.start; });
}

function manageOut_(r) {
  const now = Date.now(), cut = CONFIG.CANCEL_BEFORE_HOURS * 36e5, lead = CONFIG.MIN_LEAD_HOURS * 36e5;
  const seats = mySessions_(r.code), pkg = keyOf_(PKG, r.paket), level = keyOf_(LEVEL, r.level);
  const bt = r.batch ? batches_().filter(function (x) { return x.id === r.batch; })[0] : null;
  const status = r.status === ST.PAID ? 'paid' : r.status === ST.WAIT && active_(r) ? 'pending' : r.status === ST.VERIFY && active_(r) ? 'verify'
    : r.status === ST.QUOTE ? 'quote' : r.status === ST.WAITLIST ? 'waitlist' : 'closed';
  const live = status === 'paid' || status === 'pending' || status === 'verify';
  return {
    ok: true, code: r.code, name: r.nama, status: status, proofUrl: proofUrl_(r.code),
    package: pkg, level: level, credits: r.credits, total: r.total || 0, paid: r.paid || 0, due: Math.max(0, (r.total || 0) - (r.paid || 0)),
    deadline: r.deadline instanceof Date ? iso_(r.deadline) : '',
    batch: bt ? { id: bt.id, title: bt.title } : null,
    canUpgrade: live && pkg === 'trial' && !!bt && bt.sessions[1].getTime() - now >= lead,
    sessions: seats.map(function (s) {
      return { start: iso_(s.start), seat: s.kursi, n: s.n || 0, title: s.batch ? sessionTitle_(level, s.n) : '', type: s.type, batch: s.batch,
        past: s.start.getTime() < now, canDrop: (pkg === 'private' || pkg === 'custom') && s.start.getTime() - now >= cut };
    }),
  };
}

function manage_(b) { return manageOut_(findBooking_(b)); }

function add_(b) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  let r, added;
  try {
    r = findBooking_(b);
    if (!active_(r) || r.status === ST.QUOTE) throw new Error('Pendaftaran ini sudah tidak aktif. Hubungi kami lewat WhatsApp, ya.');
    const pkg = keyOf_(PKG, r.paket), level = keyOf_(LEVEL, r.level);
    if (pkg !== 'private') throw new Error('Untuk kelas semi-privat, pakai tombol Ganti jadwal atau Pindah batch.');
    const picks = Array.isArray(b.sessions) ? b.sessions : [];
    const mine = mySessions_(r.code);
    if (!picks.length) throw new Error('Pilih minimal satu sesi.');
    if (mine.length + picks.length > r.credits) throw new Error('Jatah sesimu tinggal ' + Math.max(0, r.credits - mine.length) + '.');
    const st = stateFor_(picks);
    added = validatePicks_(picks, pkg, level, st, mine.map(function (s) { return s.start.getTime(); }));
    appendSeats_(r.code, level, r.nama, added.map(function (x) { return { start: x.start, kursi: x.kursi, type: SEAT_TYPE.PRIVATE }; }));
    if (r.status === ST.PAID) added.forEach(function (s) { attach_(r, s.start, null); });
  } finally { lock.releaseLock(); }
  try {
    sendMail_(r.email, 'Sesi baru tersimpan · ' + r.code, '<p>Halo ' + esc_(r.nama) + ',</p><p>Sesi ini sudah masuk ke jadwalmu:</p>' + schedHtml_(added) +
      (r.status === ST.PAID ? '<p>Undangan Google Calendar-nya sudah kami kirim.</p>' : '<p>Undangan Calendar menyusul setelah pembayaran dikonfirmasi.</p>') + footer_());
  } catch (err) { console.error(err); }
  return manageOut_(bookingAt_(r.row));
}

function drop_(b) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  let r;
  try {
    r = findBooking_(b);
    const k = new Date(b.start).getTime();
    const s = mySessions_(r.code).filter(function (x) { return x.start.getTime() === k; })[0];
    if (!s) throw new Error('Sesi itu tidak ada di jadwalmu.');
    if (s.batch) throw new Error('Untuk kelas semi-privat, pakai tombol Ganti jadwal.');
    if (s.start.getTime() - Date.now() < CONFIG.CANCEL_BEFORE_HOURS * 36e5) throw new Error('Sesi kurang dari ' + CONFIG.CANCEL_BEFORE_HOURS + ' jam lagi, jadi tidak bisa dibatalkan dari sini. Chat kami lewat WhatsApp, ya.');
    sheet_(SHEET_SEATS).getRange(s.row, SCOL['Status']).setValue(SEAT_OFF);
    if (r.status === ST.PAID) detach_(r, s.start);
  } finally { lock.releaseLock(); }
  return manageOut_(bookingAt_(r.row));
}

/** Peserta membatalkan pendaftarannya sendiri (sebelum lunas). Semua kursinya langsung dilepas. */
function selfCancel_(b) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  let r;
  try {
    r = findBooking_(b);
    if (r.status === ST.PAID || r.paid > 0) throw reason_('Pendaftaran yang sudah dibayar tidak bisa dibatalkan dari sini. Chat kami lewat WhatsApp, ya.', 'paid');
    if (!active_(r) && r.status !== ST.WAITLIST) throw new Error('Pendaftaran ini sudah tidak aktif.');
    cancelRow_(r.row);
  } finally { lock.releaseLock(); }
  try { sendMail_(ownerEmail_(), '[Dibatalkan peserta] ' + r.code + ' · ' + r.nama, '<p>' + esc_(r.nama) + ' membatalkan pendaftaran ' + r.code + ' sebelum bayar. Kursinya sudah dilepas otomatis.</p>'); } catch (err) { console.error(err); }
  return manageOut_(bookingAt_(r.row));
}

/* ======================= KONFIRMASI (PEMILIK) ======================= */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Kelas Claude')
    .addItem('Konfirmasi lunas (baris terpilih)', 'confirmSelected')
    .addItem('Batalkan pendaftaran (baris terpilih)', 'cancelSelected')
    .addSeparator()
    .addItem('Lepas booking yang lewat batas bayar', 'expireHolds')
    .addItem('Setup ulang sheet dan trigger', 'setup')
    .addToUi();
}

function confirmSelected() { eachSelected_(confirmRow_, 'dikonfirmasi'); }
function cancelSelected() { eachSelected_(cancelRow_, 'dibatalkan'); }

function eachSelected_(fn, label) {
  const ui = SpreadsheetApp.getUi();
  const sh = SpreadsheetApp.getActiveSheet();
  if (sh.getName() !== SHEET_BOOKING) return ui.alert('Buka tab "Booking" dan pilih baris pendaftar dulu.');
  const range = sh.getActiveRange(), done = [];
  for (let r = range.getRow(); r < range.getRow() + range.getNumRows(); r++) {
    if (r < 2) continue;
    try { if (fn(r)) done.push(sh.getRange(r, COL['Kode']).getValue()); }
    catch (err) { ui.alert('Baris ' + r + ': ' + (err.message || err)); }
  }
  if (done.length) ui.alert(done.length + ' pendaftaran ' + label + ': ' + done.join(', '));
}

/** Trigger installable: ubah kolom Status jadi "Lunas" atau "Batal" langsung dari Sheet. */
function onStatusEdit(e) {
  if (!e || !e.range) return;
  const sh = e.range.getSheet();
  if (sh.getName() === SHEET_PROOF) return onProofEdit_(e);
  if (sh.getName() !== SHEET_BOOKING) return;
  // satu sel atau beberapa baris sekaligus (copy-paste / tarik ke bawah)
  editedRows_(e.range, COL['Status']).forEach(function (row) {
    const cell = sh.getRange(row, COL['Status']), v = String(cell.getValue());
    try {
      if (v === ST.PAID) confirmRow_(row, true);
      if (v === ST.CANCEL) cancelRow_(row, true);
      cell.setNote('');
    } catch (err) { cell.setNote('Gagal: ' + (err.message || err)); }
  });
}

/** Baris-baris yang ikut diedit pada kolom tertentu (abaikan header). */
function editedRows_(range, col) {
  if (!col || col < range.getColumn() || col > range.getColumn() + range.getNumColumns() - 1) return [];
  const rows = [];
  for (let r = Math.max(2, range.getRow()); r < range.getRow() + range.getNumRows(); r++) rows.push(r);
  return rows;
}

function confirmRow_(row) {
  const r = bookingAt_(row);
  if (r.confirmed && r.status === ST.PAID) return false;
  const seats = mySessions_(r.code);
  seats.forEach(function (s) { attach_(r, s.start, s); });
  const sh = sheet_(SHEET_BOOKING);
  sh.getRange(row, COL['Status']).setValue(ST.PAID);
  sh.getRange(row, COL['Dikonfirmasi']).setValue(new Date());
  sh.getRange(row, COL['Sudah dibayar']).setValue(r.total);
  try {
    const left = keyOf_(PKG, r.paket) === 'private' ? r.credits - seats.length : 0;
    const bt = r.batch ? batches_().filter(function (x) { return x.id === r.batch; })[0] : null;
    sendMail_(r.email, 'Pembayaran valid, kursimu sudah resmi · ' + r.code,
      '<p>Halo ' + esc_(r.nama) + ',</p><p>Pembayaran untuk kode <b>' + r.code + '</b> sudah kami cek dan <b>valid</b>. Kursimu sudah resmi terbooking' + (bt ? ' di <b>' + esc_(bt.title) + '</b>' : '') + '. Undangan Google Calendar juga sudah kami kirim ke email ini.</p>' +
      schedMeetHtml_(seats) + (left > 0 ? '<p>Kamu masih punya ' + left + ' sesi lagi. Pilih jadwalnya kapan saja di ' + manageLink_() + ' dengan kode ' + r.code + '.</p>' : '') +
      (keyOf_(PKG, r.paket) === 'trial' ? '<p>Suka sesi pertamanya? Kamu bisa lanjut ke sesi 2-4 di batch yang sama lewat ' + manageLink_() + '. Biaya sesi coba ini dihitung sebagai bagian paket.</p>' : '') +
      '<p>Sampai ketemu di kelas.</p>' + footer_());
  } catch (err) { console.error(err); }
  return true;
}

function cancelRow_(row) {
  const r = bookingAt_(row);
  const wasPaid = r.status === ST.PAID || r.confirmed;
  const freed = {};
  mySessions_(r.code).forEach(function (s) {
    sheet_(SHEET_SEATS).getRange(s.row, SCOL['Status']).setValue(SEAT_OFF);
    if (wasPaid) detach_(r, s.start);
    if (s.batch) freed[s.batch] = 1;
  });
  sheet_(SHEET_BOOKING).getRange(row, COL['Status']).setValue(ST.CANCEL);
  Object.keys(freed).forEach(notifyWaitlist_);
  return true;
}

/** Trigger tiap jam: lepas pendaftaran yang belum bayar setelah batas waktu. */
function expireHolds() {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  const freed = {};
  try {
    const now = new Date();
    bookings_().forEach(function (r) {
      if ((r.status !== ST.WAIT && r.status !== ST.VERIFY) || !(r.deadline instanceof Date) || r.deadline > now) return;
      if (r.paid > 0) { revertUpgrade_(r); return; } // sesi coba yang sudah lunas tidak ikut hangus
      mySessions_(r.code).forEach(function (s) { sheet_(SHEET_SEATS).getRange(s.row, SCOL['Status']).setValue(SEAT_OFF); if (s.batch) freed[s.batch] = 1; });
      sheet_(SHEET_BOOKING).getRange(r.row, COL['Status']).setValue(ST.EXPIRED);
      try {
        sendMail_(r.email, 'Pendaftaran ' + r.code + ' kedaluwarsa',
          '<p>Halo ' + esc_(r.nama) + ',</p><p>Batas pembayaran dan verifikasi untuk <b>' + r.code + '</b> sudah lewat, jadi kursinya kami lepas. Kalau masih mau ikut, daftar lagi lewat ' +
          (CONFIG.SITE_URL || 'situs kami') + ' atau chat WhatsApp ' + waText_() + '.</p>');
      } catch (err) { console.error(err); }
    });
  } finally { lock.releaseLock(); }
  Object.keys(freed).forEach(notifyWaitlist_);
  try { goNoGo_(); } catch (err) { console.error('go/no-go', err); }
  try { ensureOpenBatches_(); } catch (err) { console.error('batch', err); }
}

/* ======================= SETUP ======================= */

/** Tambah judul kolom baru di ujung tanpa mengganggu data lama. */
function migrateHeaders_(sh, headers) {
  if (sh.getLastRow() === 0) { sh.appendRow(headers); return; }
  const head = sh.getRange(1, 1, 1, headers.length).getValues()[0];
  headers.forEach(function (h, i) { if (head[i] === '' || head[i] == null) sh.getRange(1, i + 1).setValue(h); });
}

function setup() {
  const ss = SpreadsheetApp.getActive();
  ss.setSpreadsheetTimeZone(CONFIG.TIMEZONE);

  const b = sheet_(SHEET_BOOKING, true);
  migrateHeaders_(b, BOOKING_HEADERS);
  b.setFrozenRows(1);
  b.getRange(1, 1, 1, BOOKING_HEADERS.length).setFontWeight('bold');
  b.getRange(2, COL['Status'], 2000, 1).setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList([ST.WAIT, ST.VERIFY, ST.PAID, ST.CANCEL, ST.EXPIRED, ST.QUOTE, ST.WAITLIST], true).build());
  fixFormats_(b);
  b.getRange(2, COL['Sudah dibayar'], 2000, 1).setNumberFormat('#,##0');

  const s = sheet_(SHEET_SEATS, true);
  migrateHeaders_(s, SEAT_HEADERS);
  s.setFrozenRows(1);
  s.getRange(1, 1, 1, SEAT_HEADERS.length).setFontWeight('bold');
  s.getRange(2, SCOL['Mulai'], 5000, 1).setNumberFormat('ddd dd/MM/yyyy HH:mm');
  s.getRange(2, SCOL['Status'], 5000, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList([SEAT_ON, SEAT_OFF], true).build());
  s.getRange(2, SCOL['Sesi ke'], 5000, 1).setNumberFormat('0');

  const bt = sheet_(SHEET_BATCH, true);
  migrateHeaders_(bt, BATCH_HEADERS);
  bt.setFrozenRows(1);
  bt.getRange(1, 1, 1, BATCH_HEADERS.length).setFontWeight('bold');
  bt.getRange(2, BCOL['Sesi 1'], 1000, 4).setNumberFormat('ddd dd/MM/yyyy HH:mm');
  bt.getRange(2, BCOL['Dibuat'], 1000, 1).setNumberFormat('dd/MM/yyyy HH:mm');
  bt.getRange(2, BCOL['No'], 1000, 1).setNumberFormat('0');
  bt.getRange(2, BCOL['Status'], 1000, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Buka', 'Tutup', 'Batal'], true).build());

  const sum = sheet_(SHEET_SUMMARY, true);
  sum.clear();
  sum.getRange(1, 1).setFormula('=IFERROR(QUERY(Jadwal!A1:I, "select B, G, H, C, count(A) where F = \'Aktif\' and B is not null group by B, G, H, C order by B label B \'Sesi\', G \'Batch\', H \'Sesi ke\', C \'Level\', count(A) \'Kursi terisi\'", 1), "Belum ada sesi terisi")');
  sum.getRange('A:A').setNumberFormat('ddd dd/MM/yyyy HH:mm');
  sum.setFrozenRows(1);

  setupForm_();

  ScriptApp.getProjectTriggers().forEach(function (tr) {
    if (['onStatusEdit', 'expireHolds', 'onProofSubmit'].indexOf(tr.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(tr);
  });
  ScriptApp.newTrigger('onStatusEdit').forSpreadsheet(ss).onEdit().create();
  ScriptApp.newTrigger('onProofSubmit').forSpreadsheet(ss).onFormSubmit().create();
  ScriptApp.newTrigger('expireHolds').timeBased().everyMinutes(10).create();

  CalendarApp.getDefaultCalendar().getName();
  MailApp.getRemainingDailyQuota();
  console.log('Setup selesai. Advanced Calendar API: ' + (hasAdvancedCalendar_() ? 'aktif (Meet otomatis)' : 'tidak aktif (pakai MEET_LINK)'));
}

/* ======================= CALENDAR ======================= */

function hasAdvancedCalendar_() { return typeof Calendar !== 'undefined' && !!Calendar.Events; }
function calId_() { return CONFIG.CALENDAR_ID; }
function cal_() { return CONFIG.CALENDAR_ID === 'primary' ? CalendarApp.getDefaultCalendar() : CalendarApp.getCalendarById(CONFIG.CALENDAR_ID); }
function plainId_(id) { return String(id).replace(/@google\.com$/, ''); }
function evKey_(start) { return 'ev_' + start.getTime(); }

function slotTitle_(r) {
  const pkg = keyOf_(PKG, r.paket);
  if (pkg === 'semi') return CONFIG.EVENT_PREFIX + ' · ' + r.level + ' (semi-privat)';
  if (pkg === 'private') return CONFIG.EVENT_PREFIX + ' · Privat ' + r.level + ' · ' + r.nama;
  return CONFIG.EVENT_PREFIX + ' · Custom · ' + r.nama;
}

/** Masukkan peserta ke event sesi itu. Event dibuat sekali per sesi; peserta berikutnya ditambahkan sebagai tamu. */
function attach_(r, start, seat) {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty(evKey_(start));
  if (id) {
    try { addGuest_(id, r.email); return; } catch (err) { console.warn('event hilang, dibuat ulang: ' + err); }
  }
  const nid = createEvent_(eventTitle_(r, seat), start, 'Sesi ' + CONFIG.SESSION_MINUTES + ' menit. Daftar kursi ada di Sheet tab Jadwal.', [r.email]);
  props.setProperty(evKey_(start), nid);
}

/** Judul event: "Kelas Claude · Pemula B03 · Sesi 2/4 · Prompt yang jelas" untuk batch, atau privat/custom. */
function eventTitle_(r, seat) {
  if (seat && seat.batch) {
    const bt = batches_().filter(function (x) { return x.id === seat.batch; })[0];
    const lv = bt ? bt.level : keyOf_(LEVEL, r.level);
    return CONFIG.EVENT_PREFIX + ' · ' + LEVEL[lv] + ' B' + pad2_(bt ? bt.no : 0) + ' · Sesi ' + seat.n + '/' + CONFIG.SESSIONS + ' · ' + sessionTitle_(lv, seat.n);
  }
  return slotTitle_(r);
}

function detach_(r, start) {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty(evKey_(start));
  if (!id) return;
  const k = start.getTime();
  const books = bookings_();
  const stillPaid = seatRows_().some(function (s) {
    if (s.status !== SEAT_ON || s.start.getTime() !== k || s.code === r.code) return false;
    const b = books.filter(function (x) { return x.code === s.code; })[0];
    return b && b.status === ST.PAID;
  });
  if (stillPaid) removeGuest_(id, r.email);
  else { deleteEvent_(id); props.deleteProperty(evKey_(start)); }
}

function createEvent_(title, start, description, guests) {
  const end = new Date(start.getTime() + CONFIG.SESSION_MINUTES * 6e4);
  const desc = description + (CONFIG.MEET_LINK && !hasAdvancedCalendar_() ? '\n\nLink kelas: ' + CONFIG.MEET_LINK : '') + '\n\n' + CONFIG.CLASS_NAME;
  if (hasAdvancedCalendar_()) {
    const ev = Calendar.Events.insert({
      summary: title, description: desc,
      start: { dateTime: start.toISOString(), timeZone: CONFIG.TIMEZONE }, end: { dateTime: end.toISOString(), timeZone: CONFIG.TIMEZONE },
      attendees: guests.map(function (g) { return { email: g }; }), reminders: { useDefault: true },
      conferenceData: { createRequest: { requestId: Utilities.getUuid(), conferenceSolutionKey: { type: 'hangoutsMeet' } } },
    }, calId_(), { conferenceDataVersion: 1, sendUpdates: guests.length ? 'all' : 'none' });
    return ev.id;
  }
  const opts = { description: desc };
  if (guests.length) { opts.guests = guests.join(','); opts.sendInvites = true; }
  return cal_().createEvent(title, start, end, opts).getId();
}

function deleteEvent_(id) {
  try {
    if (hasAdvancedCalendar_()) Calendar.Events.remove(calId_(), plainId_(id), { sendUpdates: 'all' });
    else { const ev = cal_().getEventById(/@/.test(id) ? id : id + '@google.com'); if (ev) ev.deleteEvent(); }
  } catch (err) { console.warn('hapus event gagal ' + id + ': ' + err); }
}

function addGuest_(id, email) {
  if (hasAdvancedCalendar_()) {
    const ev = Calendar.Events.get(calId_(), plainId_(id));
    if (ev.status === 'cancelled') throw new Error('event dibatalkan');
    const att = ev.attendees || [];
    if (!att.some(function (a) { return String(a.email).toLowerCase() === email; })) att.push({ email: email });
    Calendar.Events.patch({ attendees: att }, calId_(), plainId_(id), { sendUpdates: 'all' });
  } else {
    const ev = cal_().getEventById(/@/.test(id) ? id : id + '@google.com');
    if (!ev) throw new Error('event tidak ada');
    ev.addGuest(email);
  }
}

function removeGuest_(id, email) {
  try {
    if (hasAdvancedCalendar_()) {
      const ev = Calendar.Events.get(calId_(), plainId_(id));
      const att = (ev.attendees || []).filter(function (a) { return String(a.email).toLowerCase() !== email; });
      Calendar.Events.patch({ attendees: att }, calId_(), plainId_(id), { sendUpdates: 'all' });
    } else {
      const ev = cal_().getEventById(/@/.test(id) ? id : id + '@google.com');
      if (ev) ev.removeGuest(email);
    }
  } catch (err) { console.warn(err); }
}

/* ======================= EMAIL ======================= */

function schedHtml_(sessions) {
  if (!sessions.length) return '';
  return '<p><b>Jadwal</b><br>' + sessions.map(seatLabel_).join('<br>') + '</p>';
}
function seatLabel_(s) {
  const lv = s.levelKey || keyOf_(LEVEL, s.level);
  return (s.n && s.batch ? 'Sesi ' + s.n + ' · ' + sessionTitle_(lv, s.n) + ' · ' : '') + fmt_(s.start) + (isSeatNo_(s.kursi) ? ' · kursi ' + s.kursi : '');
}

/** Jadwal + link Google Meet tiap sesi (kalau layanan Google Calendar API aktif). */
function schedMeetHtml_(sessions) {
  if (!sessions.length) return '';
  const props = PropertiesService.getScriptProperties();
  return '<p><b>Jadwal kamu</b><br>' + sessions.map(function (s) {
    let link = '';
    try {
      const id = props.getProperty(evKey_(s.start));
      if (id && hasAdvancedCalendar_()) link = Calendar.Events.get(calId_(), plainId_(id)).hangoutLink || '';
    } catch (err) {}
    return seatLabel_(s) + (link ? ' · <a href="' + link + '">link Meet</a>' : '');
  }).join('<br>') + '</p>';
}
function manageLink_() { return CONFIG.SITE_URL ? '<a href="' + CONFIG.SITE_URL + '#atur">' + CONFIG.SITE_URL + '#atur</a>' : 'halaman Atur jadwal'; }

function mailBooking_(m) {
  const pkgName = PKG[m.pkg] + (m.level ? ' ' + LEVEL[m.level] : '');
  const where = m.batchTitle ? ' · <b>' + esc_(m.batchTitle) + '</b>' : '';
  let body;
  if (m.status === ST.WAITLIST) {
    body = '<p>Halo ' + esc_(m.name) + ',</p><p>Kamu masuk daftar tunggu' + where + '. Begitu ada kursi kosong, kami kabari lewat email ini. Kode kamu <b>' + m.code + '</b>.</p>' +
      '<p>Kalau tidak mau menunggu, batch lain untuk level yang sama ada di ' + (CONFIG.SITE_URL || 'situs kami') + '.</p>';
  } else if (m.status === ST.WAIT) {
    const what = m.pkg === 'trial' ? 'sesi coba (Sesi 1)' : CONFIG.SESSIONS + ' sesi';
    body = '<p>Halo ' + esc_(m.name) + ',</p><p>Terima kasih sudah daftar <b>' + esc_(CONFIG.CLASS_NAME) + '</b> (' + pkgName + ')' + where + '. Kode pesertamu <b>' + m.code + '</b>. Kursimu kami tahan sampai <b>' + fmt_(m.payBy) + '</b> (' + CONFIG.HOLD_HOURS + ' jam).</p>' +
      '<p><b>Total: ' + rp_(m.total) + '</b> untuk ' + what + (m.early ? ' (harga early-bird ' + rp_(m.per) + ' per sesi)' : '') + '<br>' +
      'Transfer ke ' + esc_(CONFIG.BANK_NAME) + ' ' + esc_(CONFIG.BANK_NUMBER) + ' a.n. ' + esc_(CONFIG.BANK_HOLDER) + '<br>Berita transfer: <b>' + m.code + '</b></p>' +
      schedHtml_(m.sessions) +
      '<p><b>Setelah transfer, isi form bukti pembayaran sebelum batas waktu:</b><br>' + (proofUrl_(m.code) ? '<a href="' + proofUrl_(m.code) + '">' + proofUrl_(m.code) + '</a>' : '(link form menyusul)') + '</p>' +
      '<p>Kami cek paling lambat 1x24 jam. Begitu valid, undangan Google Calendar dan link Meet masuk ke email ini. Kalau lewat batas tanpa bukti, kursinya otomatis dilepas.</p>';
  } else {
    body = '<p>Halo ' + esc_(m.name) + ',</p><p>Permintaan sesi custom kamu (kode <b>' + m.code + '</b>) sudah masuk. Kami cek topiknya dan kirim harga final lewat WhatsApp paling lambat besok.</p>' + schedHtml_(m.sessions);
  }
  sendMail_(m.email, 'Pendaftaran ' + m.code + ' · ' + CONFIG.CLASS_NAME, body + footer_());
  sendMail_(ownerEmail_(), '[Booking baru] ' + m.code + ' · ' + pkgName + (m.batchTitle ? ' · ' + m.batchTitle : '') + ' · ' + m.name,
    '<p><b>' + m.status + '</b></p><p>' + esc_(m.name) + '<br>' + esc_(m.email) + '<br>WA: ' + esc_(m.wa) + '</p>' +
    (m.total ? '<p>Total ' + rp_(m.total) + (m.early ? ' (early-bird)' : '') + '</p>' : '') + schedHtml_(m.sessions) + (m.note ? '<p>Catatan: ' + esc_(m.note) + '</p>' : '') +
    (m.status === ST.WAIT ? '<p>Setelah bukti masuk, tandai Valid di tab Bukti Bayar.</p>' : ''));
}

function sendMail_(to, subject, html) { MailApp.sendEmail({ to: to, subject: subject, htmlBody: html, name: 'Skillactiv', replyTo: ownerEmail_() }); }
function footer_() { return '<p style="color:#666">Skillactiv · WhatsApp ' + waText_() + (CONFIG.SITE_URL ? ' · ' + CONFIG.SITE_URL : '') + '</p>'; }
function ownerEmail_() { return CONFIG.OWNER_EMAIL || Session.getEffectiveUser().getEmail(); }
function waText_() { return '+' + CONFIG.WHATSAPP; }

/* ======================= FORM BUKTI BAYAR ======================= */

/** Buat Google Form bukti pembayaran (sekali saja) dan sambungkan ke Sheet ini, tab "Bukti Bayar". */
function setupForm_() {
  const props = PropertiesService.getScriptProperties();
  const ss = SpreadsheetApp.getActive();
  let form = null;
  const fid = props.getProperty('FORM_ID');
  if (fid) { try { form = FormApp.openById(fid); } catch (e) { form = null; } }
  if (!form) {
    form = FormApp.create('Bukti Pembayaran · ' + CONFIG.CLASS_NAME);
    form.setDescription('Isi form ini setelah transfer, paling lambat ' + CONFIG.HOLD_HOURS + ' jam setelah daftar. Kode peserta ada di halaman konfirmasi dan email pendaftaranmu.\n' +
      'Fill this in after your transfer, within ' + CONFIG.HOLD_HOURS + ' hours of booking. Your participant code is on the confirmation page and in your email.');
    form.setConfirmationMessage('Terima kasih. Kami cek paling lambat 1x24 jam. Setelah valid, undangan Google Calendar masuk ke email kamu.\nThanks! We will check within 24 hours. Once it is valid, your Google Calendar invite will arrive by email.');
    form.setAllowResponseEdits(false);
    form.addTextItem().setTitle(Q_CODE).setHelpText('Contoh: CL-7KQ2').setRequired(true)
      .setValidation(FormApp.createTextValidation().setHelpText('Format kode: CL- lalu 4 huruf/angka').requireTextMatchesPattern('^\\s*[Cc][Ll]-[A-Za-z0-9]{4}\\s*$').build());
    form.addTextItem().setTitle('Nama pemilik rekening pengirim').setRequired(true);
    form.addTextItem().setTitle('Bank atau e-wallet pengirim').setRequired(true);
    form.addTextItem().setTitle('Jumlah yang ditransfer (Rp)').setRequired(true)
      .setValidation(FormApp.createTextValidation().requireNumber().build());
    form.addDateTimeItem().setTitle('Tanggal dan jam transfer').setRequired(true);
    form.addParagraphTextItem().setTitle('Catatan (opsional)');
    form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
    props.setProperty('FORM_ID', form.getId());
    SpreadsheetApp.flush();
  }
  // simpan link isian otomatis untuk kode peserta
  const item = form.getItems(FormApp.ItemType.TEXT).filter(function (it) { return it.getTitle() === Q_CODE; })[0];
  const pre = form.createResponse().withItemResponse(item.asTextItem().createResponse('CLXCODE')).toPrefilledUrl();
  props.setProperty('FORM_PREFILL', pre);
  props.setProperty('FORM_URL', form.getPublishedUrl());

  // tab jawaban -> "Bukti Bayar" + kolom monitor di ujung
  let sh = ss.getSheetByName(SHEET_PROOF);
  if (!sh) {
    sh = ss.getSheets().filter(function (x) { try { return x.getFormUrl() && x.getFormUrl().indexOf(form.getId()) >= 0; } catch (e) { return false; } })[0];
    if (sh) sh.setName(SHEET_PROOF);
  }
  if (sh) ensureProofCols_(sh);
}

/** Kolom monitor di ujung tab Bukti Bayar, plus dropdown Valid / Invalid / Pending. */
function ensureProofCols_(sh) {
  if (sh.getName() !== SHEET_PROOF) sh.setName(SHEET_PROOF);
  const head = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0];
  PROOF_EXTRA.forEach(function (h) { if (head.indexOf(h) < 0) { sh.getRange(1, sh.getLastColumn() + 1).setValue(h).setFontWeight('bold'); } });
  const col = proofCol_(sh, 'Status verifikasi');
  sh.getRange(2, col, 2000, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList([VERIF.PENDING, VERIF.VALID, VERIF.INVALID], true).build());
  sh.setFrozenRows(1);
}

function proofBase_() {
  const pre = PropertiesService.getScriptProperties().getProperty('FORM_PREFILL');
  return pre ? { prefill: pre, placeholder: 'CLXCODE' } : null;
}
function proofUrl_(code) {
  const b = proofBase_();
  return b ? b.prefill.replace(b.placeholder, encodeURIComponent(code)) : '';
}
function proofCol_(sh, title) { return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].indexOf(title) + 1; }

/** Trigger: setiap ada yang mengisi form bukti bayar. */
function onProofSubmit(e) {
  if (!e || !e.range) return;
  const sh = e.range.getSheet();
  if (sh.getName() !== SHEET_PROOF) {
    let fromForm = false;
    try { fromForm = !!sh.getFormUrl(); } catch (err) {}
    if (!fromForm) return;
    ensureProofCols_(sh);
  }
  const row = e.range.getRow();
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  let r = null, note = '';
  try {
    const code = String(sh.getRange(row, proofCol_(sh, Q_CODE)).getValue()).trim().toUpperCase();
    r = bookings_().filter(function (x) { return x.code === code; })[0];
    if (!r) note = 'Kode tidak ditemukan';
    else if (r.status === ST.PAID) note = 'Sudah lunas';
    else if (!active_(r)) note = 'Sudah ' + r.status.toLowerCase() + ', kursi sudah dilepas';
    else {
      note = ST.VERIFY;
      if (r.status === ST.WAIT) {
        const b = sheet_(SHEET_BOOKING);
        b.getRange(r.row, COL['Status']).setValue(ST.VERIFY);
        // 24 jam dihitung dari saat daftar (atau saat lanjut paket), yaitu batas bayar dikurangi HOLD_HOURS
        const base = r.deadline instanceof Date ? r.deadline.getTime() - CONFIG.HOLD_HOURS * 36e5 : r.created.getTime();
        b.getRange(r.row, COL['Batas bayar']).setValue(new Date(base + CONFIG.VERIFY_HOURS * 36e5));
      }
    }
    const set = function (h, v) { const c = proofCol_(sh, h); if (c) sh.getRange(row, c).setValue(v); };
    set('Nama terdaftar', r ? r.nama : '-');
    set('Paket', r ? r.paket + (r.level ? ' ' + r.level : '') : '-');
    set('Total tagihan', r ? r.total - r.paid : '');
    set('Status booking', note);
    set('Status verifikasi', VERIF.PENDING);
  } finally { lock.releaseLock(); }
  try {
    sendMail_(ownerEmail_(), '[Bukti bayar] ' + (r ? r.code + ' · ' + r.nama : 'kode tidak dikenal'),
      '<p>Bukti pembayaran baru masuk. Cek tab <b>' + SHEET_PROOF + '</b>, lalu ubah kolom <b>Status verifikasi</b> jadi Valid atau Invalid.</p>' +
      (r ? '<p>Tagihan: ' + rp_(r.total - r.paid) + '</p>' : '') + '<p>Status: ' + esc_(note) + '</p>');
  } catch (err) { console.error(err); }
}

/** Kamu ubah "Status verifikasi" di tab Bukti Bayar. */
function onProofEdit_(e) {
  const sh = e.range.getSheet(), col = proofCol_(sh, 'Status verifikasi');
  editedRows_(e.range, col).forEach(function (row) {
    const cell = sh.getRange(row, col);
    proofRow_(sh, row, String(cell.getValue()), cell);
  });
}

function proofRow_(sh, row, value, cell) {
  const e = { value: value, range: cell };
  const code = String(sh.getRange(row, proofCol_(sh, Q_CODE)).getValue()).trim().toUpperCase();
  const r = bookings_().filter(function (x) { return x.code === code; })[0];
  const setNote = function (v) { const c = proofCol_(sh, 'Status booking'); if (c) sh.getRange(row, c).setValue(v); };
  try {
    if (!r) { setNote('Kode tidak ditemukan'); return; }
    if (e.value === VERIF.VALID) {
      if (r.status === ST.PAID) { setNote('Sudah lunas'); return; }
      if (!active_(r)) { setNote('Booking sudah ' + r.status.toLowerCase() + '. Kursinya sudah dilepas, hubungi peserta.'); return; }
      confirmRow_(r.row);
      setNote('Lunas, undangan terkirim');
    } else if (e.value === VERIF.INVALID) {
      if (r.status === ST.VERIFY && active_(r)) sheet_(SHEET_BOOKING).getRange(r.row, COL['Status']).setValue(ST.WAIT);
      setNote('Bukti ditolak, peserta diminta kirim ulang');
      try {
        sendMail_(r.email, 'Bukti pembayaran ' + r.code + ' belum bisa kami terima',
          '<p>Halo ' + esc_(r.nama) + ',</p><p>Bukti pembayaran untuk <b>' + r.code + '</b> belum cocok dengan catatan kami. Cek lagi nominal dan rekening tujuan, lalu kirim ulang lewat form ini sebelum ' +
          (r.deadline instanceof Date ? fmt_(r.deadline) : 'batas waktu') + ':<br><a href="' + proofUrl_(r.code) + '">' + proofUrl_(r.code) + '</a></p><p>Ada pertanyaan? Chat WhatsApp ' + waText_() + '.</p>' + footer_());
      } catch (err) { console.error(err); }
    }
  } catch (err) { e.range.setNote('Gagal: ' + (err.message || err)); }
}

/* ======================= DATA ======================= */

function sheet_(name, create) {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(name);
  if (!sh && create) sh = ss.insertSheet(name);
  if (!sh) throw new Error('Sheet "' + name + '" belum ada. Jalankan setup() dulu.');
  return sh;
}

function bookings_() {
  const sh = sheet_(SHEET_BOOKING), n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, BOOKING_HEADERS.length).getValues().map(function (v, i) { return rowObj_(v, i + 2); }).filter(function (r) { return r.code; });
}
function bookingAt_(row) { return rowObj_(sheet_(SHEET_BOOKING).getRange(row, 1, 1, BOOKING_HEADERS.length).getValues()[0], row); }
function rowObj_(v, row) {
  const g = function (h) { return v[COL[h] - 1]; };
  return {
    row: row, code: String(g('Kode') || '').trim(), created: g('Dibuat') instanceof Date ? g('Dibuat') : new Date(0), status: String(g('Status')), paket: String(g('Paket')),
    level: String(g('Level')), nama: String(g('Nama')), email: String(g('Email')).trim().toLowerCase(), wa: String(g('WhatsApp')), note: String(g('Catatan')),
    early: g('Early-bird') === true || String(g('Early-bird')).toUpperCase() === 'TRUE', total: num_(g('Total')), deadline: g('Batas bayar'),
    credits: num_(g('Jatah sesi')) > 0 ? num_(g('Jatah sesi')) : CONFIG.SESSIONS, confirmed: !!g('Dikonfirmasi'),
    batch: String(g('Batch') || '').trim(), paid: num_(g('Sudah dibayar')),
  };
}

function seatRows_() {
  const sh = sheet_(SHEET_SEATS), n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, SEAT_HEADERS.length).getValues().map(function (v, i) {
    return { row: i + 2, code: String(v[0]).trim(), start: toDate_(v[1]), level: String(v[2]), kursi: isSeatNo_(v[3]) ? Number(v[3]) : String(v[3]), nama: String(v[4]), status: String(v[5]),
      batch: String(v[6] || '').trim(), n: num_(v[7]), type: String(v[8] || '') };
  }).filter(function (s) { return s.code && !isNaN(s.start); });
}

function active_(r) { return r.status === ST.PAID || r.status === ST.QUOTE || ((r.status === ST.WAIT || r.status === ST.VERIFY) && r.deadline instanceof Date && r.deadline > new Date()); }
function earlyUsed_(rows) { return rows.filter(function (r) { return r.paket === PKG.semi && r.early && active_(r); }).length; }

/* ======================= UTIL ======================= */

function newCode_(rows) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', used = {};
  rows.forEach(function (r) { used[r.code] = 1; });
  let c;
  do { c = 'CL-'; for (let i = 0; i < 4; i++) c += chars.charAt(Math.floor(Math.random() * chars.length)); } while (used[c]);
  return c;
}
/** Angka dari sel; sel yang terformat tanggal tidak dianggap angka. */
function pad2_(n) { return (n < 10 ? '0' : '') + n; }
function num_(v) { if (v instanceof Date) return 0; const n = Number(v); return isNaN(n) ? 0 : n; }
function reason_(msg, reason) { const e = new Error(msg); e.reason = reason; return e; }
function clean_(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max); }
function keyOf_(map, label) { for (const k in map) if (map[k] === label) return k; return ''; }
function toDate_(v) { return v instanceof Date ? v : Utilities.parseDate(String(v).trim(), CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm'); }
function iso_(d) { return new Date(d).toISOString(); }
function rp_(n) { return 'Rp' + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
function esc_(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function fmt_(d) {
  const p = Utilities.formatDate(new Date(d), CONFIG.TIMEZONE, 'u|d|M|yyyy|HH.mm').split('|');
  return HARI[Number(p[0]) % 7] + ', ' + p[1] + ' ' + BULAN[Number(p[2]) - 1] + ' ' + p[3] + ' · ' + p[4] + ' WIB';
}
