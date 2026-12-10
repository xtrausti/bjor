import { useRef, useState } from 'preact/hooks';
import { z } from 'zod';
import { personIcon, ranking } from '../lib/display';
import type { AdminState } from '../lib/display';

const setupFile = z.object({
  version: z.literal(1),
  event: z.object({ name: z.string(), join_code: z.string().nullable(), categories: z.array(z.unknown()), tags: z.array(z.string()),
    simple_ballot: z.boolean().optional() }),
  beers: z.array(z.object({ id: z.string(), position: z.number().int(), name: z.string() }).passthrough()).max(200),
  questions: z.array(z.object({ beer_id: z.string().nullable(), prompt: z.string(), type: z.enum(['multiple_choice', 'numeric', 'boolean']) }).passthrough()).max(1000),
});

const resetOptions = [
  ['beer', 'Hreinsa einkunnir eins bjórs'],
  ['ratings', 'Hreinsa allar einkunnir og svör'],
  ['participants', 'Hreinsa þátttakendur og öll þeirra gögn'],
  ['event', 'Endurstilla viðburð og halda uppsetningu'],
] as const;

function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type Cell = string | number | boolean | null | undefined;

function downloadCsv(name: string, headers: string[], rows: Cell[][]) {
  const csv = [headers, ...rows].map(row => row.map(value => {
    const text = typeof value === 'boolean' ? (value ? 'Já' : 'Nei') : String(value ?? '');
    // Spreadsheet formulas must stay inert when names or comments come from players.
    const safe = typeof value === 'string' && /^(?:\s*[=+@-]|[\t\r\n])/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  }).join(',')).join('\r\n');
  download(name + '.csv', '\uFEFF' + csv + '\r\n', 'text/csv;charset=utf-8');
}

function setupFrom(state: AdminState) {
  const { name, join_code, categories, tags, simple_ballot } = state.event;
  return {
    version: 1,
    event: { name, join_code, categories, tags, simple_ballot },
    beers: state.beers.map(({ id, position, name, brewery, style, abv, price_isk, description, image_url }) =>
      ({ id, position, name, brewery, style, abv, price_isk, description, image_url })),
    questions: state.questions.map(({ beer_id, type, prompt, options, correct_option, correct_number, correct_bool, tolerance_full,
      tolerance_half, auto_answer }) => ({ beer_id, type, prompt, options, correct_option: auto_answer ? null : correct_option,
      correct_number, correct_bool: auto_answer ? null : correct_bool, tolerance_full, tolerance_half, auto_answer })),
  };
}

export function DataPanel({ state, action }: { state: AdminState; action(name: string, args?: Record<string, unknown>): Promise<boolean> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const [scope, setScope] = useState<(typeof resetOptions)[number]>();
  const [beerId, setBeerId] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [importError, setImportError] = useState('');
  const [importing, setImporting] = useState(false);
  const nameDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Atlantic/Reykjavik' }).format(new Date());
  const hasPeople = state.participants.length > 0;
  const hasTestData = state.participants.some(person => person.is_test);
  const participantNames = new Map(state.participants.map(person => [person.id, person.name]));
  const beerNames = new Map(state.beers.map(beer => [beer.id, beer.name]));
  const questions = new Map(state.questions.map(question => [question.id, question]));
  const file = (label: string) => `jolabjorsmakk-${label}-${nameDate}`;

  async function importFile(input: HTMLInputElement) {
    const selected = input.files?.[0];
    input.value = '';
    if (!selected) return;
    setImportError('');
    setImporting(true);
    try {
      if (selected.size > 2_000_000) throw new Error();
      const parsed = setupFile.parse(JSON.parse(await selected.text()));
      if (confirm(`Flytja inn „${parsed.event.name}“? Núverandi bjórar og spurningar verða leyst af hólmi.`)) {
        await action('admin_import', { p_json: parsed });
      }
    } catch {
      setImportError('Skráin er ekki gild JSON-uppsetning eða er stærri en 2 MB.');
    } finally {
      setImporting(false);
    }
  }

  return <>
    <section className="panel admin-form">
      <h2>Flytja út eða inn</h2>
      <div className="admin-inline">
        <button className="button secondary" onClick={() => {
          const categories = state.event.categories;
          downloadCsv(file('einkunnir'), ['Þátttakandi', 'Bjór', ...categories.map(c => c.label), 'Bragðmerki', 'Athugasemd'],
            state.ratings.map(r => [participantNames.get(r.participant_id), beerNames.get(r.beer_id),
              ...categories.map(c => r.scores[c.key]), r.tags.join(', '), r.comment]));
        }}>Einkunnir · CSV</button>
        <button className="button secondary" onClick={() => downloadCsv(file('svor'), ['Þátttakandi', 'Bjór', 'Spurning', 'Svar'],
          state.answers.map(a => {
            const question = questions.get(a.question_id);
            return [participantNames.get(a.participant_id), beerNames.get(question?.beer_id ?? ''), question?.prompt,
              a.option_index == null ? a.number_value ?? a.bool_value : question?.options?.[a.option_index]];
          }))}>Svör · CSV</button>
        <button className="button secondary" onClick={() => {
          const scores = new Map(ranking(state).map(person => [person.id, person]));
          downloadCsv(file('thatttakendur'), ['Nafn', 'Jólasveinn', 'Mætti (UTC)', 'Stig', 'Sæti', 'Prufuþátttakandi'],
            state.participants.map(person => [person.name, personIcon(person.avatar), person.created_at,
              scores.get(person.id)?.total, scores.get(person.id)?.rank, person.is_test]));
        }}>Þátttakendur · CSV</button>
        <button className="button secondary" onClick={() => download(file('oll-gogn') + '.json',
          JSON.stringify({ ...state, ranking: ranking(state) }, null, 2), 'application/json')}>Öll gögn · JSON</button>
        <button className="button secondary" onClick={() => download(file('uppsetning') + '.json',
          JSON.stringify(setupFrom(state), null, 2), 'application/json')}>Uppsetning · JSON</button>
      </div>
      <button className="button secondary" disabled={hasPeople || importing} onClick={() => importInput.current?.click()}>
        {importing ? 'Flyt inn…' : 'Flytja inn uppsetningu úr JSON'}
      </button>
      <input hidden ref={importInput} type="file" accept=".json,application/json" onChange={e => void importFile(e.currentTarget)}/>
      {hasPeople && <p className="muted">Innflutningur er í boði þegar enginn þátttakandi er skráður.</p>}
      {importError && <p role="alert" className="banner">{importError}</p>}
    </section>
    <section className="panel admin-form">
      <h2>Prufugögn</h2>
      <a className="underline text-candle" href={import.meta.env.BASE_URL + 'prufuuppsetning.json'} download>Sækja dæmi um uppsetningu · JSON</a>
      {!hasPeople && <button className="button secondary" onClick={() => void action('admin_seed_test_data')}>
        Búa til 15 prufuþátttakendur með slembieinkunnum
      </button>}
      {hasTestData && <button className="button secondary" onClick={() => void action('admin_delete_test_data')}>Fjarlægja prufugögn</button>}
      {hasPeople && !hasTestData && <p className="muted">Prufugögn eru í boði þegar enginn þátttakandi er skráður.</p>}
    </section>
    <section className="panel admin-form">
      <h2>Hreinsa gögn</h2>
      <div className="admin-inline">
        {resetOptions.map(option => <button key={option[0]} className="button secondary"
          disabled={option[0] === 'beer' && !state.beers.length} onClick={() => {
            setScope(option);
            setBeerId(state.beers[0]?.id ?? '');
            setConfirmation('');
            dialog.current?.showModal();
          }}>{option[1]}</button>)}
      </div>
      <dialog className="admin-dialog" ref={dialog} aria-labelledby="reset-title">
        <form className="admin-form" onSubmit={e => {
          e.preventDefault();
          if (!scope || confirmation !== 'HREINSA' || (scope[0] === 'beer' && !beerId)) return;
          dialog.current?.close();
          void action('admin_reset', { p_scope: scope[0], p_beer_id: scope[0] === 'beer' ? beerId : null, p_confirm: confirmation });
        }}>
          <h2 id="reset-title">{scope?.[1] ?? 'Hreinsa gögn'}</h2>
          {scope?.[0] === 'beer' && <label className="admin-field">Bjór
            <select className="field" value={beerId} onChange={e => setBeerId(e.currentTarget.value)}>
              {state.beers.map(beer => <option key={beer.id} value={beer.id}>{beer.name}</option>)}
            </select>
          </label>}
          <label className="admin-field">Sláðu inn HREINSA til að staðfesta
            <input className="field" value={confirmation} onInput={e => setConfirmation(e.currentTarget.value)} autocomplete="off" required/>
          </label>
          <div className="admin-inline">
            <button type="button" className="button secondary" onClick={() => dialog.current?.close()}>Hætta við</button>
            <button className="button" disabled={confirmation !== 'HREINSA'}>Hreinsa</button>
          </div>
        </form>
      </dialog>
    </section>
  </>;
}
