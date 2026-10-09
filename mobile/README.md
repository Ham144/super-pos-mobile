before build :

tolong jangan ganti lagi app.json | package.json | babel | metro.config dan segala root
karena kalau error sangat sulit,
jangan rusak :
npx expo-doctor sudah 15/15
web juga sudah jalan untuk debugging
bisa build apk sudah

ganti default BASE_URL
"platforms": ["android"]

**ini ga berlaku lagi karena udah prebuild dan ada native module
eas build -p android --profile preview
eas build -p android --profile production
**-----------------------------

//jalankan aplikasi yg udah prebuild begini
npx expo run:android

//untuk build production begini :
npx expo prebuild --platform android
cd android
.\gradlew.bat assembleRelease "-PreactNativeArchitectures=armeabi-v7a,arm64-v8a"
adb install -r app\build\outputs\apk\release\app-release.apk
(jangan jalankan npm run bundlejs sebelum assembleRelease: bundle sudah dibuat otomatis oleh gradle.
 kalau muncul error EXPO_ROUTER_APP_ROOT, reset cache metro:
 npx expo export:embed --platform android --dev false --entry-file node_modules/expo-router/entry.js --bundle-output ..\tmp.bundle --reset-cache)

//untuk update code langsung tanpa reinstall
eas update --branch production --platform android --message "Tes sinkronisasi final"

cara cara meningkatkan responsifitas terakhir:
"platforms": ["android"]
hapus {
// "react-dom": "18.3.1",
// "react-native-web": "~0.19.10"
}

untuk production web :
npx expo export --platform web

update code javascript dan UI tanpa reinstall pakai lib expo-updates
tanpa reinstall : eas update --branch production --message "Perbaikan UI dan logika printer"
atau: npm run patch (set environment=production lalu eas update branch production)
app clone ini: package com.csi.superpos, EAS project @mastermind144/csi-super-pos, channel production.
OTA hanya masuk ke APK dengan runtimeVersion sama (1.0.0). Ganti native module / runtimeVersion = build APK ulang.

Log perubahan / TODO web: lihat `frontend/todo.md` (juga ditampilkan di Home web admin).

---

## Human e2e test checklist

`[]` belum 

`[x]` sudah tes.

### Auth — harus sukses

[x] Mobile login app (username/password) → masuk, token tersimpan  
[x] Mobile login LDAP → masuk (user AD valid + ada di kasirList outlet)  
[x] Web login app → cookie token, masuk Home  
[x] Web login LDAP → cookie token, masuk Home  
[x] Logout web → cookie hilang, API berikutnya 401 / balik login  
[x] Logout / clear session mobile → balik Login, data sesi terhapus  
[x] Ganti backend URL di mobile settings → ping OK → login ke server itu
[x] inventory berganti saat outlet diganti paksa
[x] tombol sync muncul outlet mode offline, dan hilang mode 

### Auth — harus gagal

[x] Login app password salah → "Kredensial salah", tidak masuk  
[x] Login app username tidak ada → "Kredensial salah", tidak masuk  
[x] Login app username/password kosong → ditolak (pesan error)  
[x] Login LDAP password salah / user AD tidak ada → gagal, tidak masuk  
[x] Login LDAP AD mati / host salah → gagal, tidak masuk  
[x] Login LDAP user description kosong di AD → gagal  
[] Login LDAP akun `isDisabled=true` → 403 "Akun anda telah dinonaktifkan" 
[x] Login LDAP tanpa outlet di sistem → 403 `OUTLET_REQUIRED`
[x] Mobile request tanpa token / token dihapus → 401 → force logout ke Login
[x] Mobile token rusak / diganti manual → 401 "Invalid or expired token" → logout
[x] Web request tanpa cookie → 401 No Authentication
[x] User dihapus dari DB tapi token lama masih ada → 403 `USER_NOT_FOUND` → logout

### Authorization — harus sukses

[x] cek penguncian page yang dikunci fitur "Blocked Access By Page"
[x] Kasir dengan akses invoice → buka Invoices / transaksi OK
[x] User di `kasirList` outlet A → sync / bill outlet A OK
[x] Switch outlet ke outlet yang diizinkan → currentOutlet update, data ikut outlet baru
[] Endpoint skip outlet check (getUserInfo, switch-outlet, simple-outlet-list) tetap jalan meski outlet sedang diperbaiki

### Authorization — harus gagal

[x] Kasir LDAP default → halaman blocked (`/all_account`, `/outlet_list`, `/ldap_config`, `/item_library` edit, dll) tidak bisa dibuka / "tidak memiliki akses Fitur ini"
[x] User `blockedAccess` berisi path fitur X → UI + API path itu 403
[x] User tidak ada di `kasirList` outlet manapun → 403 `OUTLET_REQUIRED` / tidak bisa transaksi
[x] User dihapus dari `kasirList` outlet saat masih login → sync/API → `OUTLET_ACCESS_REVOKED` / diminta logout-login
[x] Admin ganti outlet user di web saat kasir masih buka app → peringatan outlet berganti → logout setelah sync
[x] Akun `isDisabled=true` (setelah sempat login) → request berikutnya 403 dinonaktifkan
[x] Coba akses API outlet B pakai sesi outlet A (bukan anggota) → ditolak
[x] SPG / role terbatas → tidak bisa buka menu yang di-block di `blockedAccess`

### Regresi umum (fitur lama, tidak ada perubahan merusak)

[] Promo
[] Diskon
[] Voucher
[] Transaksi mode stateless
[] Transaksi mode offline
[] Pembelian qty negative ditolak / aman
[] Ganti barang bonus di jalan
[] Void invoice
[] Printer gagal → handle error, status bill tidak salah jadi done
[] Race condition sync
[] Menyimpan customer
[] Kirim kwitansi tertunda
[] Bill offline outlet lain → atasi via perbarui inventory di setting
[] Invoice print auto 2x (ori + copy)
[] Print struk end of day (kelompok SKU)
[] Settlement payment method (hitung di backend)
[] Ext code searchable di bill history / invoice web

### Stateless — inventory & cetak bill

Prasyarat: outlet `mode=stateless`, stok NAV cukup, customer terisi, printer OK.

[x] Scroll daftar barang kiri → qty live dari NAV
[x] Cetak Bill tanpa diskon custom → PRINT BILL; Ext doc + SO (`SO/...`), bukan `-`
[x] Invoice Mongo `navSalesOrderNo` pola `SO/`; stock lokasi turun
[] Cetak saat NAV tidak balas SO → gagal `NAV_SO_MISSING`; struk tidak keluar SO `-`

### Stateless — diskon pending

[x] Harga di bawah web → Cetak → pending, Bayar disabled, belum ship NAV
[x] Web Approve Diskon → approved
[x] Mobile cetak lagi → ship OK, SO ada, stock turun, Bayar aktif
[x] Reject diskon → tidak bisa bayar sampai diperbaiki

### Stateless — edit line setelah ship

[x] Hapus/edit qty 1 line → undo shipment OK; bill belum done
[x] Cetak ulang → SO baru / ship ulang valid

### Stateless — bayar cash / EDC

[x] Bayar Cash/EDC → `done=true`; INV PEMBELIAN 2x
[x] Struk SO + SI; Subtotal + PPN 11% + Total cocok
[x] NAV SI dari `WsPostInvoiceSO` docNo = SO

### Midtrans (sandbox)

Prasyarat: client + server sama-sama `SB-`, Production unchecked (jangan campur).

[x] Bayar Midtrans → WebView Snap
[x] Bayar sandbox lunas → bill `done`
[x] `orderId` = SO dinormalisasi (bukan `POS-...`)
[x] NAV SI + kwitansi SO+SI OK
[x] Snap kedua bill sama → reuse token ATAU 409 sudah lunas

### Midtrans — harus gagal (key campur)

[x] midtrants outlet login belum di isi
[] Client `SB-` + server production (atau sebaliknya) → tolak `MIDTRANS_KEY_ENV_MISMATCH`
[] Centang Production + key `SB-` → tolak
[] Uncheck Production + key production → tolak
[x] Key valid create Snap sukses
[x] Simpan key di Midtrans Config dan pakai

### Void & WhatsApp

[x] Web void invoice stateless sudah ship -> diNAV undo
[x] Customer HP terisi → lunas → WA langsung (gagal jaringan tidak gagalkan bayar)

### Offline outlet

[x] Transaksi no internet mode outlet offline
[] Cetak bill mode offline tanpa SO boleh (SO `-`); guard SO hanya stateless

### Buffer operasional — harus gagal / pulih aman

[x] Stok NAV 0 / kurang → Cetak Bill ditolak; tidak ship  
[x] Midtrans lunas tapi SI NAV belum - retry/webhook - SI ada; jangan double charge
[x] Tutup app saat Snap pending → buka lagi → lanjut / sync; tidak order dobel  
[x] Bill `done` → cetak ulang kwitansi → SO+SI harusnya tetap