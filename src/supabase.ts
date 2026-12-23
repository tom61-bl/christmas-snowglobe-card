import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type OrnamentStyle = 'medallion' | 'polaroid' | 'note';

export interface OrnamentRecord {
  id: string;
  tree_slug: string;
  author: string;
  message: string;
  style: OrnamentStyle;
  photo_url: string | null;
  slot_angle: number;
  slot_y: number;
  slot_radius: number;
  created_at: string;
}

export interface NewOrnamentInput {
  author: string;
  message: string;
  style: OrnamentStyle;
  photoBlob?: Blob | null;
  slot_angle: number;
  slot_y: number;
  slot_radius: number;
}

const SUPABASE_URL = 'https://vflaejtsvufzophxphuq.supabase.co';
const SUPABASE_KEY = 'sb_publishable_kV7l5u1G38gU3VAhzlTRDA_GJ8VtBze';
const TREE_SLUG = 'christmas-2026';

let client: SupabaseClient | null = null;

function getClient(): SupabaseClient | null {
  if (!SUPABASE_URL || !SUPABASE_KEY) return null;
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}

export async function fetchSharedOrnaments(): Promise<OrnamentRecord[]> {
  const sb = getClient();
  if (!sb) return [];
  try {
    const { data, error } = await sb
      .from('ornaments')
      .select('*')
      .eq('tree_slug', TREE_SLUG)
      .order('created_at', { ascending: true })
      .limit(36);
    if (error || !data) return [];
    return data as OrnamentRecord[];
  } catch {
    return [];
  }
}

export async function createSharedOrnament(input: NewOrnamentInput): Promise<OrnamentRecord> {
  const sb = getClient();
  let photoUrl: string | null = null;

  if (sb) {
    try {
      if (input.photoBlob) {
        const ext = input.photoBlob.type === 'image/webp' ? 'webp' : 'jpg';
        const fileName = `${TREE_SLUG}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const { error: uploadErr } = await sb.storage
          .from('photos')
          .upload(fileName, input.photoBlob, {
            contentType: input.photoBlob.type || 'image/webp',
            upsert: false,
          });
        if (uploadErr) throw uploadErr;
        const { data: pub } = sb.storage.from('photos').getPublicUrl(fileName);
        photoUrl = pub.publicUrl;
      }

      const { data, error } = await sb
        .from('ornaments')
        .insert({
          tree_slug: TREE_SLUG,
          author: input.author,
          message: input.message,
          style: input.style,
          photo_url: photoUrl,
          slot_angle: input.slot_angle,
          slot_y: input.slot_y,
          slot_radius: input.slot_radius,
        })
        .select('*')
        .single();

      if (error) throw error;
      return data as OrnamentRecord;
    } catch {
      // Graceful offline/local fallback so the user can always hang their ornament locally
    }
  }

  // Offline / local fallback
  if (input.photoBlob) {
    photoUrl = await blobToDataUrl(input.photoBlob);
  }
  return {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    tree_slug: TREE_SLUG,
    author: input.author,
    message: input.message,
    style: input.style,
    photo_url: photoUrl,
    slot_angle: input.slot_angle,
    slot_y: input.slot_y,
    slot_radius: input.slot_radius,
    created_at: new Date().toISOString(),
  };
}

export async function updateOrnamentPosition(
  id: string,
  slot_angle: number,
  slot_y: number,
  slot_radius: number,
): Promise<void> {
  const sb = getClient();
  if (!sb || id.startsWith('local-')) return;
  try {
    await sb
      .from('ornaments')
      .update({ slot_angle, slot_y, slot_radius })
      .eq('id', id);
  } catch {
    // ignore offline errors
  }
}

export function subscribeToOrnaments(
  onInsert: (record: OrnamentRecord) => void,
  onUpdate?: (record: OrnamentRecord) => void,
): () => void {
  const sb = getClient();
  if (!sb) return () => {};

  const channel = sb
    .channel(`ornaments:${TREE_SLUG}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'ornaments',
        filter: `tree_slug=eq.${TREE_SLUG}`,
      },
      (payload) => {
        if (payload.new) {
          onInsert(payload.new as OrnamentRecord);
        }
      },
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'ornaments',
        filter: `tree_slug=eq.${TREE_SLUG}`,
      },
      (payload) => {
        if (payload.new && onUpdate) {
          onUpdate(payload.new as OrnamentRecord);
        }
      },
    )
    .subscribe();

  return () => {
    void sb.removeChannel(channel);
  };
}

const OWNED_STORAGE_KEY = 'xmas-snowglobe-owned-ornaments';

export function getOwnedOrnamentIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(OWNED_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

export function markOrnamentOwned(id: string): void {
  const set = getOwnedOrnamentIds();
  set.add(id);
  try {
    window.localStorage.setItem(OWNED_STORAGE_KEY, JSON.stringify([...set]));
  } catch {
    // ignore private mode errors
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read photo'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Compresses any uploaded photo client-side to a crisp <= 720px WebP (or JPEG fallback)
 * while preserving full natural aspect ratio for uncropped modal display.
 */
export async function compressPhotoFile(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const maxDim = 760;
  let w = bitmap.width;
  let h = bitmap.height;
  if (w > maxDim || h > maxDim) {
    if (w >= h) {
      h = Math.round((h / w) * maxDim);
      w = maxDim;
    } else {
      w = Math.round((w / h) * maxDim);
      h = maxDim;
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();

  const tryEncode = (type: string, quality: number) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), type, quality));

  const webp = await tryEncode('image/webp', 0.84);
  if (webp && webp.size > 0 && webp.type === 'image/webp') return webp;
  const jpg = await tryEncode('image/jpeg', 0.85);
  if (!jpg) throw new Error('Could not encode photo');
  return jpg;
}
