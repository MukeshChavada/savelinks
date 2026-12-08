# SaveLinks — Visual Link Organizer, Crop Capture, Vault & Link Player

Save any link (Videos, Reels, Websites, Audio, Books, Images) with a compressed visual thumbnail, organize everything inside nested folders, attach multiple backup/mirror URLs, protect sensitive links inside a hashed Private Vault with Recovery Key support, and step through saved links one by one using the built-in **Next / Prev Link Player**.

## Folder Structure

- `extension/` — Loadable Manifest V3 browser extension (works in **Chrome**, **Opera**, **Edge**, **Brave**)
- `tests/` — Unit tests for core schema, canonical deduplication, Vault cryptography, folder hierarchy, mirror switching, queue navigation, and backup validation

## How to Load the Extension (Chrome / Opera / Edge)

1. Open your browser:
   - **Chrome:** go to `chrome://extensions`
   - **Opera:** go to `opera://extensions`
   - **Edge:** go to `edge://extensions`
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked**.
4. Select the `extension` folder inside this workspace:
   `c:\Users\CM\Downloads\Save Links\extension`
5. Pin **SaveLinks** to your browser toolbar for 1-click access.

## Key Features

- **Smart Duplicate Detection & Media Source Extractor:**
  - Automatically cleans tracking parameters (`utm_*`, `fbclid`, `gclid`, `si`, `ref`) and unifies YouTube links (`watch?v=`, `youtu.be/`, `shorts/`) to alert you before saving duplicates—offering **Update Image / Mirrors** or **Save Copy**.
  - Detects embedded/direct `<video>`, `<audio>`, `.m3u8`, `.mp4` sources on the page so you can attach them as backup mirrors in one click.
- **Upgraded On-Page Visual Cropper (`Alt+Shift+S`):**
  - Supports **Aspect Ratio Presets** (`Free`, `16:9`, `4:3`, `1:1`, `9:16`), **movable selection box**, **4 corner resize handles**, and **Full Screen** capture directly over a frozen page overlay.
- **Backup / Mirror Links per Item:**
  - Attach multiple alternative URLs to any saved link and switch between them smoothly if a primary link stops working.
- **Built-in Link Player (`Prev` / `Next`):**
  - Click **▶ Play Folder** or **▶ Play Selected** (in Multi-Select mode) to launch a dedicated real browser tab controlled by an on-page **Floating Control Bar**, the **Extension Popup**, or keyboard shortcuts:
    - `Alt + Shift + Right` — Next link in queue
    - `Alt + Shift + Left` — Previous link in queue
    - `Alt + Shift + M` — Switch to next working backup/mirror link
    - `Alt + Shift + S` — Crop thumbnail on current page & save
- **Automatic Encrypted Local & Google Drive Backups (Survives Uninstall / Browser Reset):**
  - **Zero-Knowledge Encrypted Vaults in Every Backup:** Even when Private Vault or Ghost Vault are **locked**, links inside them are encrypted locally with **Hybrid RSA-OAEP + AES-256-GCM** before saving (`schemaVersion: 3`). After reinstalling or resetting your browser, restoring the backup puts Public links back immediately and queues your encrypted Vault/Ghost payloads—entering your original PIN or Recovery Key automatically decrypts and restores every hidden link into its vault.
  - **Custom PC Folder Auto-Save (`File System Access API`):** Pick any folder on your PC (e.g., `D:\Backups\SaveLinks`) to continuously write `savelinks-autobackup.json` on changes.
  - **Background PC Auto-Save (`Downloads\SaveLinks-Backups\`):** Automatically saves `savelinks-latest-backup.json` in the background even when the Library tab is closed.
  - **Google Drive Auto-Backup (Chrome & Opera):** Connect your Google account (`drive.file` scope) to auto-upload and 1-click restore `SaveLinks_Backups/savelinks-autobackup.json`.
  - **All Dates Formatted `DD-MM-YYYY`:** Backup filenames, metadata (`exportedAt`), and Backup History timestamps strictly use `DD-MM-YYYY`.
- **2-Tier Privacy: Private Vault & Invisible Ghost Vault ("More Private"):**
  - **Private Vault:** Protected by locally salted **SHA-256 PIN hashing** (4–8 digits), RAM-only session unlock (auto-locks on browser close), **Recovery Key (`SL-XXXX-XXXX-XXXX`)**, **Inactivity Auto-Lock**, **Stealth Disguise Name & Icon**, **Auto-Vault Domain/Keyword Rules**, and **Emergency Panic Lock (`Alt+L` or double-`Esc` in Library)**.
  - **2nd-Level Ghost Vault ("More Private"):** Completely invisible with **zero buttons on screen** and a separate salted SHA-256 passcode + Recovery Key. Unlock silently by typing your Ghost passcode in the Library **Search bar** and pressing `Enter`. Context menu options stay OFF by default for 100% stealth, and optional silent keyboard shortcuts (`quick-save-ghost`, `crop-save-ghost`) can be bound at `chrome://extensions/shortcuts`.
- **Full Visual Library (`🗂 Library`):**
  - Nested folders & subfolders, Subfolder Quick Chips, **Grid / List / Compact** view modes, drag-and-drop cards onto folders, **Multi-Select Bulk Actions**, Light/Dark theme, and **Export/Import JSON backups** with a Backup History log.

## Running Tests

```bash
npm test
```
