# Wird

A mobile-first, installable web app for memorizing the Quran.

## Put it on your phone

1. Upload every file in this folder (there are no subfolders) to any static host that
   serves HTTPS (GitHub Pages, Netlify, Cloudflare Pages). All 14 files are needed:
   without the icon files the app cannot be installed.
2. Open the address on your phone and choose "Add to Home Screen".
3. On first open it downloads the Uthmani text once (about 2 MB) and keeps it
   on the device. Audio is downloaded per ayah as you study and kept for offline use.

To try it on a computer: `python3 -m http.server 8000` in this folder, then open
http://localhost:8000.

## Sources

- Text: `https://api.alquran.cloud/v1/quran/quran-uthmani` (Tanzil Uthmani text).
  The app never contains or edits Quran text. It checks 114 surahs, 6236 ayat and
  604 pages on download, and compares a fingerprint with the copy it was built against.
- Listening: when you recite into the microphone, the phone's own speech recognition
  writes what it hears, and the app compares that with a plain-spelling copy of the same
  text (`quran-simple-clean`, same source). That copy is never shown; the page always
  shows the Uthmani text. Works in Chrome on Android with an internet connection.
  Phone speech recognition is not trained on Quran recitation, so treat its marks as a
  helper and correct them when it mishears.
- Audio: Mahmoud Khalil Al-Husary from everyayah.com.
- Fonts: Amiri Quran and Readex Pro (SIL Open Font License).

## Your data

Progress is stored on the device only. Use Settings, Backup to export or import.
When online, the app always loads the newest uploaded files.
