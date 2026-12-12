# Wird

A mobile-first, installable web app for memorizing the Quran.

## Put it on your phone

1. Upload this folder as it is to any static host that serves HTTPS
   (Netlify, Cloudflare Pages, GitHub Pages, Vercel).
2. Open the address on your phone and choose "Add to Home Screen".
3. On first open it downloads the Uthmani text once (about 2 MB) and keeps it
   on the device. Audio is downloaded per ayah as you study and kept for offline use.

To try it on a computer: `python3 -m http.server 8000` in this folder, then open
http://localhost:8000.

## Sources

- Text: `https://api.alquran.cloud/v1/quran/quran-uthmani` (Tanzil Uthmani text).
  The app never contains or edits Quran text. It checks 114 surahs, 6236 ayat and
  604 pages on download, and compares a fingerprint with the copy it was built against.
- Audio: Mahmoud Khalil Al-Husary from everyayah.com.
- Fonts: Amiri Quran and Readex Pro (SIL Open Font License).

## Your data

Progress is stored on the device only. Use Settings, Backup to export or import.
After changing any app file, raise the version in `sw.js` (`wird-shell-v1`) so phones pick it up.
