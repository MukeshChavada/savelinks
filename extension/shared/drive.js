/**
 * Google Drive Backup & Restore client using chrome.identity.launchWebAuthFlow
 * so it works across Chrome, Opera, Edge, and Brave with user-scoped drive.file access.
 */

const DRIVE_FOLDER_NAME = 'SaveLinks_Backups';
const DRIVE_BACKUP_FILE = 'savelinks-autobackup.json';
const DRIVE_STATE_KEY = 'driveAuthState';

export function getDriveRedirectUrl() {
  if (typeof chrome !== 'undefined' && chrome.identity?.getRedirectURL) {
    return chrome.identity.getRedirectURL();
  }
  return '';
}

export async function getDriveConnectionState() {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) {
    return { connected: false, email: '' };
  }
  const res = await chrome.storage.local.get(DRIVE_STATE_KEY);
  const state = res[DRIVE_STATE_KEY];
  if (!state?.accessToken) {
    return { connected: false, email: '' };
  }
  return {
    connected: true,
    email: state.email || 'Google Account',
    expiresAt: state.expiresAt || 0
  };
}

export async function disconnectGoogleDrive() {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    await chrome.storage.local.remove(DRIVE_STATE_KEY);
  }
  return { ok: true };
}

export async function connectGoogleDrive(clientId) {
  const cleanClientId = String(clientId || '').trim();
  if (!cleanClientId) {
    return {
      ok: false,
      error: 'Enter your Google OAuth Client ID before connecting Google Drive.'
    };
  }
  if (!chrome.identity?.launchWebAuthFlow) {
    return { ok: false, error: 'Browser identity API is unavailable.' };
  }

  const redirectUri = getDriveRedirectUrl();
  const scopes = [
    'https://www.googleapis.com/auth/drive.file',
    'https://www.googleapis.com/auth/userinfo.email'
  ].join(' ');

  const authUrl =
    'https://accounts.google.com/o/oauth2/v2/auth?' +
    `client_id=${encodeURIComponent(cleanClientId)}` +
    '&response_type=token' +
    `&redirect_uri=${encodeURIComponent(redirectUri)}` +
    `&scope=${encodeURIComponent(scopes)}` +
    '&prompt=select_account';

  const responseUrl = await new Promise((resolve, reject) => {
    chrome.identity.launchWebAuthFlow({ url: authUrl, interactive: true }, (url) => {
      if (chrome.runtime.lastError || !url) {
        reject(new Error(chrome.runtime.lastError?.message || 'Google sign-in cancelled.'));
        return;
      }
      resolve(url);
    });
  });

  const hash = responseUrl.split('#')[1] || '';
  const params = new URLSearchParams(hash);
  const accessToken = params.get('access_token');
  const expiresIn = Number(params.get('expires_in') || 3600);
  if (!accessToken) {
    throw new Error('Could not obtain Google access token.');
  }

  let email = 'Google Account';
  try {
    const infoRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    if (infoRes.ok) {
      const info = await infoRes.json();
      if (info.email) email = info.email;
    }
  } catch {
    // ignore
  }

  const state = {
    accessToken,
    email,
    expiresAt: Date.now() + Math.max(60, expiresIn - 60) * 1000
  };
  await chrome.storage.local.set({ [DRIVE_STATE_KEY]: state });
  return { ok: true, email, accessToken };
}

async function getValidDriveToken(clientId, interactive = false) {
  const res = await chrome.storage.local.get(DRIVE_STATE_KEY);
  const state = res[DRIVE_STATE_KEY];

  if (state?.accessToken && (!state.expiresAt || Date.now() < state.expiresAt)) {
    return state.accessToken;
  }

  if (interactive && clientId) {
    const login = await connectGoogleDrive(clientId);
    if (login?.ok) return login.accessToken;
  }
  return null;
}

async function findOrCreateBackupFolder(token) {
  const q = `name='${DRIVE_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`;
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&spaces=drive&fields=files(id,name)`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (searchRes.status === 401) {
    await disconnectGoogleDrive();
    throw new Error('Google Drive session expired. Please reconnect.');
  }
  if (searchRes.ok) {
    const data = await searchRes.json();
    if (data.files?.length > 0) return data.files[0].id;
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      name: DRIVE_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder'
    })
  });
  if (!createRes.ok) {
    const err = await createRes.json().catch(() => ({}));
    throw new Error(err.error?.message || 'Failed to create Drive backup folder.');
  }
  const created = await createRes.json();
  return created.id;
}

async function findBackupFileId(token, folderId) {
  const q = `name='${DRIVE_BACKUP_FILE}' and '${folderId}' in parents and trashed=false`;
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&spaces=drive&fields=files(id,modifiedTime)`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!res.ok) return null;
  const data = await res.json();
  return data.files?.[0]?.id || null;
}

export async function uploadBackupToDrive(payload, clientId, { interactive = false } = {}) {
  const token = await getValidDriveToken(clientId, interactive);
  if (!token) {
    return {
      ok: false,
      needAuth: true,
      error: 'Google Drive session expired or disconnected. Click Connect to sign in.'
    };
  }

  const folderId = await findOrCreateBackupFolder(token);
  const existingFileId = await findBackupFileId(token, folderId);

  const boundary = `savelinks_${Date.now()}`;
  const metadata = existingFileId
    ? { name: DRIVE_BACKUP_FILE, mimeType: 'application/json' }
    : { name: DRIVE_BACKUP_FILE, mimeType: 'application/json', parents: [folderId] };

  const body =
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    `${JSON.stringify(payload)}\r\n` +
    `--${boundary}--`;

  const endpoint = existingFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${existingFileId}?uploadType=multipart`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';

  const uploadRes = await fetch(endpoint, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/related; boundary=${boundary}`
    },
    body
  });

  if (uploadRes.status === 401) {
    await disconnectGoogleDrive();
    return { ok: false, needAuth: true, error: 'Google Drive token expired. Reconnect required.' };
  }
  if (!uploadRes.ok) {
    const err = await uploadRes.json().catch(() => ({}));
    throw new Error(err.error?.message || 'Google Drive upload failed.');
  }

  return { ok: true, fileName: `${DRIVE_FOLDER_NAME}/${DRIVE_BACKUP_FILE}` };
}

export async function restoreBackupFromDrive(clientId) {
  const token = await getValidDriveToken(clientId, true);
  if (!token) {
    return { ok: false, error: 'Please connect Google Drive first.' };
  }

  const folderId = await findOrCreateBackupFolder(token);
  const fileId = await findBackupFileId(token, folderId);
  if (!fileId) {
    return {
      ok: false,
      error: `No backup file (${DRIVE_FOLDER_NAME}/${DRIVE_BACKUP_FILE}) found on Google Drive.`
    };
  }

  const fileRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!fileRes.ok) {
    throw new Error('Could not download backup file from Google Drive.');
  }
  const payload = await fileRes.json();
  return { ok: true, payload };
}
