# Frontend (Web Admin)

Log perubahan / TODO ada di `todo.md` (ditampilkan di halaman Home).

## Human E2E test checklist

Format: `[x]` lulus, `[ ]` belum dijalankan, `[fail]` gagal dan perlu tindak lanjut.

### Smoke test pra-launch — 2026-10-13

- [x] Home publik (`/`) dapat dibuka tanpa sesi dan tidak blank/error boundary.
- [x] Halaman publik dokumentasi (`/artikel_documentation`) dan About (`/about`) dapat dibuka tanpa sesi.
- [x] Route yang tidak terdaftar menampilkan halaman 404.
- [x] Login App Account dengan field kosong ditolak oleh validasi field wajib.
- [x] Login App Account dengan username yang tidak ada/password salah tetap di halaman login dan menampilkan `Kredensial salah`.
- [x] Pergantian tab App Account ↔ LDAP/SSO tersedia dan label form berubah sesuai metode.
- [x] Seluruh 24 route privat mengharuskan sesi dan menampilkan form login ketika cookie tidak tersedia.
- [x] Responsive smoke pada viewport 390×844, 768×1024, dan 1440×900 untuk Home, Login, About, dan Dokumentasi; tidak ada horizontal overflow.
- [x] Console sesi anonim tidak lagi menghasilkan error React Query `Query data cannot be undefined`.
- [x] Halaman About tidak lagi menghasilkan warning React duplicate key pada tabel endpoint.
- [x] Production build frontend berhasil.
- [x] Sesi App Account aktif berhasil membuka Invoices, Customer List, dan All Account.
- [x] Invoices: pencarian Ext Doc, detail transaksi, filter status, filter SPG, sorting kode invoice, pagination, dan export CSV.
- [ ] Invoices: pemilih tanggal native belum tervalidasi lewat browser automation; API filter tanggal sudah terverifikasi mengembalikan 3 invoice untuk 13-10-2026.
- [x] All Account: daftar akun/RBAC termuat dan validasi create account kosong menampilkan `Username diperlukan`.
- [x] Customer List: daftar dan modal edit termuat; warning atribut React dan dependency toast diperbaiki.
- [x] Sales Report: filter outlet tidak lagi menghasilkan Rp0; periode 7–13 Oktober menampilkan Rp3.196.000 dari 7 transaksi dan 11 item.
- [x] Sales Report: rincian metode pembayaran konsisten dengan total—Midtrans Rp2.594.000 (6 invoice) + Tunai Rp602.000 (1 invoice).
- [x] Sales Report: batas akhir tanggal mencakup satu hari penuh pada ranking payment method dan End of Day by SKU.
- [x] Sales Report: export CSV berhasil; 7 invoice/11 baris item dengan total Rp3.196.000.
- [x] Payment Method: daftar Tunai, Transfer, QRIS, dan Midtrans termuat; status aktif, relasi outlet, validasi form, serta lock metode sistem tampil benar.
- [x] Konfigurasi transaksi: printer default termuat dan pencarian invoice pada Kwitansi Pembayaran Tertunda bekerja.
- [x] Konfigurasi integrasi outlet Mangga2: referensi produk, SOAP NAV, dan Midtrans production termuat; key tetap dimasking.
- [x] WhatsApp dan LDAP: konfigurasi termuat dan tester menolak input kosong dengan pesan validasi yang benar.
- [x] Backend test suite lulus 68/68 dan production build frontend berhasil setelah perbaikan launch-critical.
- [ ] Login sukses LDAP dan logout menggunakan akun uji aktif.
- [ ] CRUD end-to-end setelah login: item library, promo, diskon, voucher, PO, customer, akun, SPG, outlet, payment method, dan printer.
- [ ] Alur operasional yang mengubah data: invoice void, approve/tolak diskon, cetak/test printer, pembatalan kwitansi tertunda, kirim WhatsApp, serta simpan/hapus konfigurasi.
- [ ] Verifikasi RBAC dengan akun Super Admin, Kasir, dan user yang memiliki `blockedAccess`.

Catatan: test yang belum dijalankan memerlukan akun uji aktif dan harus memakai data sandbox/non-produksi agar tidak mengubah data operasional saat pra-launch.
