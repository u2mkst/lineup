import { explain } from './cloud';
import { resizeImage } from './image';
import { MEDIA_BUCKET, mediaThumbPath, type MediaKind, type PlayerMedia } from './mediaPaths';
import { supabase } from './supabase';

const client = () => {
  if (!supabase) throw new Error('서버가 연결되어 있지 않아요');
  return supabase;
};

const storageError = (e: { message?: string; statusCode?: string | number }): Error => {
  const m = e.message ?? '';
  if (/exceeded the maximum|too large|413/i.test(m) || e.statusCode === '413') return new Error('사진 용량이 너무 커요. 다른 사진을 골라 주세요.');
  if (/mime type|not supported|415/i.test(m) || e.statusCode === '415') return new Error('JPG·PNG 사진만 올릴 수 있어요.');
  if (/row-level security|unauthorized|403|not authorized/i.test(m) || e.statusCode === '403') return new Error('관리자만 올릴 수 있어요. 로그인했는지 확인해 주세요.');
  return explain(e);
};

export async function fetchPlayerMedia(): Promise<Record<string, PlayerMedia>> {
  const { data, error } = await client().from('player_media').select('player_id, photo_path, signature_path');
  if (error) throw explain(error);
  const out: Record<string, PlayerMedia> = {};
  for (const r of data ?? []) out[String(r.player_id)] = { photo: (r.photo_path as string | null) ?? null, signature: (r.signature_path as string | null) ?? null };
  return out;
}

/** Shrinks the picture in the browser, uploads it (a photo as a big and a small copy), points the player at it and removes the old file. */
export async function uploadPlayerImage(playerId: string, kind: MediaKind, file: File, previous: string | null): Promise<string> {
  const sb = client();
  if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|heic)$/i.test(file.name)) throw new Error('사진 파일(JPG·PNG)을 골라 주세요.');
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const base = `${playerId}/${kind}-${stamp}`;
  const files: { path: string; blob: Blob; type: string }[] = kind === 'photo'
    ? [
        { path: `${base}.jpg`, blob: await resizeImage(file, { aspect: 4 / 5, maxWidth: 800, type: 'image/jpeg', quality: 0.85 }), type: 'image/jpeg' },
        { path: `${base}-s.jpg`, blob: await resizeImage(file, { aspect: 4 / 5, maxWidth: 400, type: 'image/jpeg', quality: 0.8 }), type: 'image/jpeg' },
      ]
    : [{ path: `${base}.png`, blob: await resizeImage(file, { aspect: null, maxWidth: 600, type: 'image/png' }), type: 'image/png' }];

  const done: string[] = [];
  try {
    for (const f of files) {
      const { error } = await sb.storage.from(MEDIA_BUCKET).upload(f.path, f.blob, { contentType: f.type, cacheControl: '31536000' });
      if (error) throw storageError(error);
      done.push(f.path);
    }
    const col = kind === 'photo' ? 'photo_path' : 'signature_path';
    const { error } = await sb.from('player_media').upsert({ player_id: playerId, [col]: files[0].path, updated_at: new Date().toISOString() }, { onConflict: 'player_id' });
    if (error) throw explain(error);
  } catch (e) {
    if (done.length) await sb.storage.from(MEDIA_BUCKET).remove(done).catch(() => undefined);
    throw e;
  }
  if (previous) await removeFiles(previous);
  return files[0].path;
}

export async function removePlayerImage(playerId: string, kind: MediaKind, current: string): Promise<void> {
  const col = kind === 'photo' ? 'photo_path' : 'signature_path';
  const { error } = await client().from('player_media').upsert({ player_id: playerId, [col]: null, updated_at: new Date().toISOString() }, { onConflict: 'player_id' });
  if (error) throw explain(error);
  await removeFiles(current);
}

/** Best effort: a leftover file is harmless, so a failure here is not shown. */
async function removeFiles(path: string): Promise<void> {
  const paths = /-s\.[A-Za-z0-9]+$/.test(path) ? [path] : [path, mediaThumbPath(path)];
  await client().storage.from(MEDIA_BUCKET).remove(paths).catch(() => undefined);
}
