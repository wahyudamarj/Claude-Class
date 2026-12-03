/*
  KELAS CLAUDE · SKILLACTIV
  Satu-satunya file yang perlu kamu isi untuk situs ini.
  Semua yang diawali "ISI_" masih placeholder dan tampil di situs sebagai [isi ...].
  Bagian backend (Google Sheet + Calendar) diisi terpisah di apps-script/Code.gs. Lihat README.md.
*/
window.CLASS_CONFIG = {
  // URL Web App dari Google Apps Script (berakhiran /exec). Kosong = mode demo.
  APPS_SCRIPT_URL: "https://script.google.com/macros/s/AKfycbxNLdB7e1k8ud3yNx6-tcKELZKUsGSfo64m0pvV02l829uduUrdLpwpo_4wHlGpvAuz/exec",

  // Nomor WhatsApp admin. Format internasional tanpa +, spasi, atau strip. Contoh pola: 62 lalu nomor tanpa 0 di depan.
  WHATSAPP: "6287739365816",

  EMAIL: "skillactiv@gmail.com",

  // Rekening tujuan transfer
  BANK: {
    name: "Bank Mandiri",
    number: "1370018399259",
    holder: "WAHYU DAMAR JATI",
  },

  // QRIS (opsional). Taruh gambar QRIS di folder assets, lalu isi misalnya "assets/qris.png". Kosong = QRIS disembunyikan.
  QRIS_IMAGE: "",

  PORTFOLIO_URL: "https://wahyudamarj.github.io/Skillactiv2027/",

  // Harga dalam rupiah. Kalau backend sudah tersambung, angka dari Code.gs yang dipakai.
  PRICES: { semi: 250000, semiEarly: 150000, private: 500000, customMin: 750000, customMax: 1000000 },
  SESSIONS: 4,
  EARLY_BIRD_QUOTA: 8,
  HOLD_HOURS: 24,
  SESSION_MINUTES: 90,
};
