import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type OrnamentStyle = 'stamp' | 'fluted' | 'wreath' | 'film' | 'medallion' | 'polaroid' | 'note';
export type LetterStyle = 'xuan' | 'botanical' | 'lace';

export interface TreeMeta {
  slug: string;
  recipient: string;
  greeting: string;
  pedestal_text: string;
  letter_style?: LetterStyle;
  created_at?: string;
}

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
  tree_slug: string;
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

export function getActiveTreeSlug(): string {
  const raw = new URLSearchParams(window.location.search).get('tree')?.trim() || '';
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
  return cleaned || 'christmas-2026';
}

export function readSwrTreeMeta(slug: string): TreeMeta | null {
  try {
    const raw = window.localStorage.getItem(`xmas-swr-meta:${slug}`);
    return raw ? (JSON.parse(raw) as TreeMeta) : null;
  } catch {
    return null;
  }
}

export function writeSwrTreeMeta(slug: string, meta: TreeMeta): void {
  try {
    window.localStorage.setItem(`xmas-swr-meta:${slug}`, JSON.stringify(meta));
  } catch {
    // ignore storage quota errors
  }
}

export function readSwrOrnaments(slug: string): OrnamentRecord[] | null {
  try {
    const raw = window.localStorage.getItem(`xmas-swr-ornaments:${slug}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OrnamentRecord[]) : null;
  } catch {
    return null;
  }
}

export function writeSwrOrnaments(slug: string, records: OrnamentRecord[]): void {
  try {
    window.localStorage.setItem(`xmas-swr-ornaments:${slug}`, JSON.stringify(records));
  } catch {
    // ignore storage quota errors
  }
}

export async function fetchTreeMeta(slug: string): Promise<TreeMeta | null> {
  const sb = getClient();
  if (!sb) return null;
  try {
    const { data, error } = await sb.from('trees').select('*').eq('slug', slug).maybeSingle();
    if (error || !data) return null;
    return data as TreeMeta;
  } catch {
    return null;
  }
}

export async function createNewTree(input: {
  recipient: string;
  greeting: string;
  pedestal_text: string;
}): Promise<TreeMeta> {
  const slug = `tree-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const record: TreeMeta = {
    slug,
    recipient: input.recipient.trim() || '[Recipient Name]',
    greeting: input.greeting.trim() || 'Merry Christmas',
    pedestal_text: input.pedestal_text.trim() || '2027',
  };
  const sb = getClient();
  if (sb) {
    try {
      const { data, error } = await sb.from('trees').insert(record).select('*').single();
      if (!error && data) return data as TreeMeta;
    } catch {
      // fall back to local record
    }
  }
  return record;
}

export async function updateTreePedestal(slug: string, pedestal_text: string): Promise<void> {
  const sb = getClient();
  if (!sb) return;
  try {
    await sb
      .from('trees')
      .upsert({ slug, pedestal_text }, { onConflict: 'slug' });
  } catch {
    // ignore offline errors
  }
}

export async function updateTreeLetterStyle(slug: string, letter_style: LetterStyle): Promise<void> {
  const sb = getClient();
  if (!sb) return;
  try {
    await sb
      .from('trees')
      .upsert({ slug, letter_style }, { onConflict: 'slug' });
  } catch {
    // ignore offline errors
  }
}

export async function fetchSharedOrnaments(treeSlug: string): Promise<OrnamentRecord[]> {
  const sb = getClient();
  if (!sb) return [];
  try {
    const { data, error } = await sb
      .from('ornaments')
      .select('*')
      .eq('tree_slug', treeSlug)
      .order('created_at', { ascending: true })
      .limit(40);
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
        const fileName = `${input.tree_slug}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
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
          tree_slug: input.tree_slug,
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
      // Offline/local fallback
    }
  }

  if (input.photoBlob) {
    photoUrl = await blobToDataUrl(input.photoBlob);
  }
  return {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    tree_slug: input.tree_slug,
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

export function subscribeToTreeRoom(
  treeSlug: string,
  handlers: {
    onOrnamentInsert: (record: OrnamentRecord) => void;
    onOrnamentUpdate: (record: OrnamentRecord) => void;
    onTreeUpdate: (meta: TreeMeta) => void;
  },
): () => void {
  const sb = getClient();
  if (!sb) return () => {};

  const channel = sb
    .channel(`room:${treeSlug}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'ornaments', filter: `tree_slug=eq.${treeSlug}` },
      (payload) => {
        if (payload.new) handlers.onOrnamentInsert(payload.new as OrnamentRecord);
      },
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'ornaments', filter: `tree_slug=eq.${treeSlug}` },
      (payload) => {
        if (payload.new) handlers.onOrnamentUpdate(payload.new as OrnamentRecord);
      },
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'trees', filter: `slug=eq.${treeSlug}` },
      (payload) => {
        if (payload.new) handlers.onTreeUpdate(payload.new as TreeMeta);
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
    // ignore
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

const MAX_UPLOAD_BYTES = 350 * 1024;

export async function compressPhotoFile(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const encodeAt = async (maxDim: number): Promise<Blob> => {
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
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0, w, h);

      const tryEncode = (type: string, quality: number) =>
        new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), type, quality));

      for (const q of [0.82, 0.7, 0.58, 0.46]) {
        const webp = await tryEncode('image/webp', q);
        if (webp && webp.size > 0 && webp.type === 'image/webp' && webp.size <= MAX_UPLOAD_BYTES) {
          return webp;
        }
        const jpg = await tryEncode('image/jpeg', q);
        if (jpg && jpg.size <= MAX_UPLOAD_BYTES) {
          return jpg;
        }
      }
      const fallback = (await tryEncode('image/webp', 0.42)) || (await tryEncode('image/jpeg', 0.42));
      if (!fallback) throw new Error('Could not encode photo');
      return fallback;
    };

    const first = await encodeAt(760);
    if (first.size <= MAX_UPLOAD_BYTES) return first;
    return await encodeAt(540);
  } finally {
    bitmap.close();
  }
}
