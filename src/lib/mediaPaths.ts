import { supabaseConfig } from './supabase';

export const MEDIA_BUCKET = 'player-media';
export type MediaKind = 'photo' | 'signature';

/** Storage paths of one player's picture and signature (null = not added yet). */
export interface PlayerMedia { photo: string | null; signature: string | null }

/** Public address of a stored file. The bucket is public, but file names carry random parts, so only people shown the address can open it. */
export const mediaUrl = (path: string) => `${supabaseConfig.url}/storage/v1/object/public/${MEDIA_BUCKET}/${path}`;

/** The small copy of a photo (for the squad grid) sits next to the big one: `x.jpg` → `x-s.jpg`. */
export const mediaThumbPath = (path: string) => path.replace(/(\.[A-Za-z0-9]+)$/, '-s$1');

