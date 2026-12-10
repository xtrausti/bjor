import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';

declare global {
  interface Window {
    APP_CONFIG?: { supabaseUrl: string; supabaseAnonKey: string; publicBaseUrl: string };
  }
}

const config = typeof window === 'undefined' ? undefined : window.APP_CONFIG;
const supabase = config?.supabaseUrl && config.supabaseAnonKey
  ? createClient(config.supabaseUrl, config.supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }) : null;

export const configured = supabase !== null;
export type Phase = 'lobby' | 'tasting' | 'results';
export type Lobby = { name: string; join_code_required: boolean; phase: Phase };
export type Guest = { participant_id: string; token: string };
export type Category = { key: string; label: string; emoji: string; enabled: boolean };
export type Beer = { id: string; position: number; name: string; brewery: string | null; style: string | null; abv: number | null; image_url: string | null; voting_open: boolean };
export type Rating = { beer_id: string; scores: Record<string, number>; tags: string[]; comment: string | null };
export type State = {
  event: { id: string; name: string; phase: Phase; active_beer_id: string | null; categories: Category[]; tags: string[]; simple_ballot?: boolean };
  participant: { id: string; name: string; avatar: string };
  participant_count: number;
  general_questions_open?: boolean;
  beers: Beer[];
  ratings: Rating[];
  questions: { id: string; beer_id: string | null; type: 'multiple_choice' | 'numeric' | 'boolean'; prompt: string; options: string[] | null }[];
  answers: { question_id: string; option_index: number | null; number_value: number | null; bool_value: boolean | null }[];
};

export const avatars = [
  ['stekkjarstaur', 'Stekkjastaur', '🐑'], ['giljagaur', 'Giljagaur', '🥛'], ['stufur', 'Stúfur', '🧤'],
  ['thvorusleikir', 'Þvörusleikir', '🥄'], ['pottasleikir', 'Pottasleikir', '🍲'], ['askasleikir', 'Askasleikir', '🥣'],
  ['hurdaskellir', 'Hurðaskellir', '🚪'], ['skyrgamur', 'Skyrgámur', '🥣'], ['bjugnakraekir', 'Bjúgnakrækir', '🍴'],
  ['gluggagaegir', 'Gluggagægir', '🪟'], ['gattathefur', 'Gáttaþefur', '👃'], ['ketkrokur', 'Ketkrókur', '🪝'],
  ['kertasnikir', 'Kertasníkir', '🕯️'],
] as const;

const joinSchema = z.object({
  p_name: z.string().trim().transform(value => value.replace(/\s+/g, ' ')).pipe(z.string().min(2).max(24)),
  p_avatar: z.enum(avatars.map(([id]) => id)), p_join_code: z.string().trim().nullable(),
  p_device_token: z.string().regex(/^[0-9a-f]{64}$/), p_confirm_duplicate: z.boolean(),
});
const ratingSchema = z.object({
  beer_id: z.uuid(), scores: z.record(z.string(), z.number().int().min(1).max(5)),
  tags: z.array(z.string()), comment: z.string().max(140).nullable(),
});

const messages: Record<string, string> = {
  invalid_admin_session: 'Gagnagrunnurinn hefur ekki verið uppfærður fyrir opið stjórnborð.',
  reset_confirmation: 'Sláðu inn HREINSA til að staðfesta.',
  invalid_reset: 'Veldu hvað á að hreinsa.',
  invalid_import: 'Skráin inniheldur ógilda uppsetningu.',
  import_has_participants: 'Innflutningur er í boði þegar enginn þátttakandi er skráður.',
  test_event_not_empty: 'Prufugögn eru í boði þegar enginn þátttakandi er skráður.',
  invalid_settings: 'Farðu yfir stillingar viðburðarins.',
  invalid_beer: 'Farðu yfir upplýsingar um bjórinn.',
  duplicate_position: 'Bjór með þessu númeri er þegar til.',
  invalid_question: 'Farðu yfir spurninguna og svarmöguleikana.',
  question_has_answers: 'Þessi spurning hefur fengið svör. Tegund, bjór og svarmöguleikar eru þá læst.',
  question_closed: 'Spurningin er lokuð.',
  question_open: 'Lokaðu spurningunni áður en þú birtir svarið.',
  invalid_answer: 'Veldu gilt svar.',
  invalid_display: 'Ekki tókst að útbúa sjónvarpsskjáinn.',
  results_unavailable: 'Niðurstöður hafa ekki verið opnaðar.',
  event_unavailable: 'Enginn viðburður er í gangi.',
  join_closed: 'Skráning er lokuð.',
  invalid_name: 'Nafnið þarf að vera 2–24 stafir.',
  invalid_avatar: 'Veldu jólasvein.',
  invalid_join_code: 'Aðgangskóðinn er rangur.',
  join_limit: 'Ekki er hægt að skrá fleiri í bili. Prófaðu aftur eftir smástund.',
  invalid_token: 'Skráningin fannst ekki. Skráðu þig aftur.',
  beer_unavailable: 'Bjórinn er ekki lengur á dagskrá.',
  beer_closed: 'Bjórnum var lokað áður en síðasta breyting vistaðist.',
  invalid_rating: 'Einkunnin var ekki vistuð. Farðu yfir reitina og reyndu aftur.',
  duplicate_name: 'Þetta nafn er þegar á listanum.',
  offline: 'Næ ekki sambandi… reyni aftur.',
};

export class RpcError extends Error {
  constructor(public code: string) { super(messages[code] ?? 'Eitthvað fór úrskeiðis. Reyndu aftur.'); }
}

export async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!supabase) throw new RpcError('offline');
  try {
    const { data, error, status } = await supabase.rpc(name, args).abortSignal(AbortSignal.timeout(10000));
    if (error) {
      if (error.message in messages) throw new RpcError(error.message);
      throw new RpcError(!status || status === 408 || status === 429 || status >= 500 ? 'offline' : 'unexpected');
    }
    return data as T;
  } catch (e) {
    if (e instanceof RpcError) throw e;
    throw new RpcError('offline');
  }
}

export const api = {
  lobby: () => rpc<Lobby>('get_lobby'),
  join(input: Omit<z.input<typeof joinSchema>, 'p_avatar'> & { p_avatar: string }) {
    const parsed = joinSchema.safeParse(input);
    if (!parsed.success) throw new RpcError(parsed.error.issues[0].path[0] === 'p_avatar' ? 'invalid_avatar' : 'invalid_name');
    return rpc<Guest>('join_event', parsed.data);
  },
  state: (token: string) => rpc<State>('get_state', { p_token: token }),
  summary: (token: string) => rpc<{points: number; rank: number | null; ratings: Rating[]}>('get_my_summary', {p_token: token}),
  answer(token: string, id: string, value: number | boolean, type: State['questions'][number]['type']) {
    const field = type === 'numeric' ? z.number().min(-1e12).max(1e12) :
      type === 'boolean' ? z.boolean() : z.number().int().min(0).max(3);
    if (!field.safeParse(value).success) throw new RpcError('invalid_answer');
    return rpc<void>('save_answer', { p_token: token, p_question_id: id,
      p_option: type === 'multiple_choice' ? value : null, p_number: type === 'numeric' ? value : null,
      p_bool: type === 'boolean' ? value : null });
  },
  save(token: string, rating: Rating) {
    if (!ratingSchema.safeParse(rating).success) throw new RpcError('invalid_rating');
    return rpc<void>('save_rating', {
      p_token: token, p_beer_id: rating.beer_id, p_scores: rating.scores, p_tags: rating.tags, p_comment: rating.comment,
    });
  },
};
