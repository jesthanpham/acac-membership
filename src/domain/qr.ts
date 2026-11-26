const PREFIX = 'acac:m:';
const UID = /^[A-Za-z0-9]{1,128}$/;

export function encodeMemberQr(uid: string): string {
  return PREFIX + uid;
}

export function decodeMemberQr(text: string): string | null {
  if (!text.startsWith(PREFIX)) return null;
  const uid = text.slice(PREFIX.length);
  return UID.test(uid) ? uid : null;
}
