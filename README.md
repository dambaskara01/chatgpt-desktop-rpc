# ChatGPT Desktop RPC

Discord Rich Presence for the ChatGPT desktop app, with ChatGPT and Codex mode, project, model, usage, and session time.

**Language / Bahasa:** [Bahasa Indonesia](#bahasa-indonesia) · [English](#english)

---

## Bahasa Indonesia

Rich Presence Discord yang mengikuti aplikasi desktop ChatGPT. Aktivitas dapat menampilkan mode ChatGPT atau Codex, nama proyek jika tersedia, model dan tingkat penalaran terakhir yang dipakai, kuota Codex jika tersedia, serta durasi sesi.

### Persyaratan

- Windows 10 atau Windows 11
- Git for Windows
- Node.js 22.13 atau lebih baru
- Discord Desktop sudah masuk ke akun
- Aplikasi desktop ChatGPT dengan fitur Codex dari Microsoft Store
- Berbagi aktivitas di Discord diizinkan untuk akun Anda

Proyek ini menggunakan Discord Application ID `1579905421307805828` yang disediakan pembuatnya. Application ID adalah ID publik, bukan Bot Token atau Client Secret. Pengguna tidak perlu membuat ID sendiri atau mendaftarkan ChatGPT secara manual.

### Instalasi

1. Pasang [Git for Windows](https://git-scm.com/download/win) dan Node.js 22.13 atau lebih baru dari [nodejs.org](https://nodejs.org/).
2. Buka PowerShell dan clone repository:

```powershell
git clone https://github.com/dambaskara01/chatgpt-desktop-rpc.git
cd chatgpt-desktop-rpc
```

3. Buka Discord Desktop dan masuk ke akun.
4. Jalankan `npm run setup`.

Perintah ini menjalankan layanan dan menambahkan shortcut ke Startup Windows untuk akun Anda. Layanan akan mulai otomatis saat Anda masuk ke Windows. `npm install` tidak diperlukan karena proyek ini menggunakan modul bawaan Node.js.

Untuk menjalankan layanan hanya saat dibutuhkan, gunakan `npm start`.

### Perintah

| Perintah | Fungsi |
| --- | --- |
| `npm start` | Memulai layanan di latar belakang. |
| `npm run status` | Memeriksa aktivitas terakhir yang dikonfirmasi Discord. |
| `npm stop` | Menghentikan layanan dan menghapus aktivitas RPC. |
| `npm run setup` | Memulai layanan dan mengaktifkan mulai otomatis saat masuk Windows. |
| `npm run uninstall` | Menghapus mulai otomatis dan menghentikan layanan. |
| `npm test` | Menjalankan tes komunikasi Discord RPC lokal. |

### Detail aktivitas

- Nama aktivitas mengikuti mode ChatGPT atau Codex yang dipilih pada aplikasi.
- Nama proyek muncul jika workspace atau proyek aktif dapat dicocokkan.
- Model dan tingkat penalaran mengikuti pemrosesan terakhir yang tercatat untuk percakapan aktif.
- Kuota lima jam dan mingguan ditampilkan sebagai persentase tersisa jika data Codex tersedia.
- Timer dihitung sejak aplikasi ChatGPT dimulai.

Detail yang tidak dapat dipastikan akan dilewati. Status `discord-acknowledged` berarti Discord Desktop menerima pembaruan. Visibilitas kepada teman mengikuti pengaturan privasi dan dukungan profil Discord.

### Privasi dan batasan

Layanan membaca judul jendela untuk mencocokkan percakapan dan nama proyek, serta metadata model dari penyimpanan lokal Codex. Judul percakapan, isi prompt, dan jawaban tidak dikirim ke Discord. Nama aktivitas, nama proyek, model, tingkat penalaran, kuota, dan timer yang tersedia dikirim melalui IPC lokal Discord.

Pembacaan mode Codex dan kuota bergantung pada format penyimpanan lokal Codex. Pembaruan besar aplikasi dapat mengubah format tersebut. Jika detail tidak muncul, periksa `npm run status`. Aktivitas dasar dan timer tetap dapat berjalan.

### Pilihan bahasa

Atur `language` di `config.json` menjadi `"id"` untuk Bahasa Indonesia atau `"en"` untuk English. Contoh:

```json
{
  "clientId": "1579905421307805828",
  "language": "id",
  "showElapsed": true
}
```

Pilihan bahasa menerjemahkan label seperti “Menggunakan” / “Using”, “Sisa” / “Remaining”, dan label kuota. Nama mode, proyek, serta model mempertahankan nama aslinya.

Atur `showElapsed` ke `false` untuk menyembunyikan timer. Setelah mengubah konfigurasi, jalankan `npm stop` lalu `npm start`.

---

## English

Discord Rich Presence for the ChatGPT desktop app. The activity can show the selected ChatGPT or Codex mode, project name when available, the last processed model and reasoning level, Codex quota when available, and session duration.

### Requirements

- Windows 10 or Windows 11
- Git for Windows
- Node.js 22.13 or newer
- Discord Desktop signed in to your account
- The ChatGPT desktop app with Codex from the Microsoft Store
- Activity sharing enabled for your Discord account

This project uses Discord Application ID `1579905421307805828`, provided by the project author. An Application ID is public and is not a Bot Token or Client Secret. Users do not need to create their own ID or manually register ChatGPT.

### Installation

1. Install [Git for Windows](https://git-scm.com/download/win) and Node.js 22.13 or newer from [nodejs.org](https://nodejs.org/).
2. Open PowerShell and clone the repository:

```powershell
git clone https://github.com/dambaskara01/chatgpt-desktop-rpc.git
cd chatgpt-desktop-rpc
```

3. Open Discord Desktop and sign in.
4. Run `npm run setup`.

This starts the service and adds a shortcut to Windows Startup for your account. The service will start automatically when you sign in to Windows. You do not need to run `npm install`, because the project uses built-in Node.js modules.

To run the service only when needed, use `npm start`.

### Commands

| Command | Purpose |
| --- | --- |
| `npm start` | Start the background service. |
| `npm run status` | Check the latest activity acknowledged by Discord. |
| `npm stop` | Stop the service and clear its RPC activity. |
| `npm run setup` | Start the service and enable Windows sign-in startup. |
| `npm run uninstall` | Remove sign-in startup and stop the service. |
| `npm test` | Run local Discord RPC communication tests. |

### Activity details

- The activity name follows the ChatGPT or Codex mode selected in the app.
- The project name appears when the active workspace or project can be matched.
- The model and reasoning level follow the last processed turn recorded for the active conversation.
- Five-hour and weekly quotas appear as remaining percentages when Codex data is available.
- The timer starts when the ChatGPT app process starts.

Details that cannot be confirmed are omitted. The `discord-acknowledged` status means Discord Desktop accepted the update. Visibility to friends depends on Discord activity privacy settings and profile support.

### Privacy and limitations

The service reads window titles to match the active conversation and project name, and reads model metadata from local Codex storage. Conversation titles, prompts, and responses are not sent to Discord. Available activity name, project, model, reasoning level, quota, and timer data are sent to Discord over local IPC.

Codex mode and quota detection depend on Codex's local storage format. Major app updates may change that format. If details do not appear, check `npm run status`. Basic activity and the timer can still work.

### Language setting

Set `language` in `config.json` to `"id"` for Indonesian or `"en"` for English. For example:

```json
{
  "clientId": "1579905421307805828",
  "language": "en",
  "showElapsed": true
}
```

The language setting translates labels such as “Using”, “Remaining”, and quota labels. Mode, project, and model names keep their original names.

Set `showElapsed` to `false` to hide the timer. After changing the configuration, run `npm stop` and then `npm start`.
