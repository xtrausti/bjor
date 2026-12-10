export type Scores = Record<string, number>;
export type Rating = { beer_id: string; participant_id: string; scores: Scores; tags: string[] };
export type Category = { key: string; enabled: boolean };
export type BeerRef = { id: string; position: number };
export type Question = {
  id: string;
  type: 'multiple_choice' | 'numeric' | 'boolean';
  correct_option?: number | null;
  correct_number?: number | null;
  correct_bool?: boolean | null;
  tolerance_full?: number | null;
  tolerance_half?: number | null;
};
export type Answer = {
  question_id: string;
  participant_id: string;
  option_index?: number | null;
  number_value?: number | null;
  bool_value?: boolean | null;
};

export function average(values: number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function valuesFor(ratings: Rating[], key: string) {
  return ratings.map(rating => rating.scores[key]).filter(value => Number.isInteger(value) && value >= 1 && value <= 5);
}

export function beerResults(beers: BeerRef[], categories: Category[], ratings: Rating[]) {
  const enabled = categories.filter(category => category.enabled).map(category => category.key);
  return beers.map(beer => {
    const entries = ratings.filter(rating => rating.beer_id === beer.id);
    const category_avg = Object.fromEntries(enabled.map(key => [key, average(valuesFor(entries, key))]));
    const overall = valuesFor(entries, 'overall');
    const overall_avg = average(overall);
    const score = average(Object.values(category_avg).filter(value => value !== null));
    const controversy = overall_avg === null || overall.length < 2
      ? null : Math.sqrt(average(overall.map(value => (value - overall_avg) ** 2))!);
    const counts = new Map<string, number>();
    for (const rating of entries) for (const tag of new Set(rating.tags)) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    const tags = [...counts].map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'is'));
    return { ...beer, category_avg, overall_avg, score, controversy, tags };
  }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1)
    || (b.overall_avg ?? -1) - (a.overall_avg ?? -1) || a.position - b.position);
}

export function questionScores(question: Question, answers: Answer[]) {
  const matches = answers.filter(answer => answer.question_id === question.id);
  const truth = question.correct_number;
  const distance = (value: number, correct: number) => Math.abs(value - correct);
  const numeric = question.type === 'numeric' && truth != null && Number.isFinite(truth);
  const guesses = matches.filter(answer => answer.number_value != null && Number.isFinite(answer.number_value));
  const closest = numeric && guesses.length ? Math.min(...guesses.map(a => distance(a.number_value!, truth))) : null;
  const sameDistance = (a: number, b: number) => Math.abs(a - b) <= Number.EPSILON * 8 * Math.max(1, a, b);
  return matches.map(answer => {
    let points = 0;
    let bonus = 0;
    if (question.type === 'multiple_choice' && question.correct_option != null) {
      points = Number(question.correct_option === answer.option_index);
    } else if (question.type === 'boolean' && question.correct_bool != null) {
      points = Number(question.correct_bool === answer.bool_value);
    } else if (numeric && answer.number_value != null && Number.isFinite(answer.number_value)) {
      const delta = distance(answer.number_value, truth);
      const full = question.tolerance_full ?? 0;
      const half = question.tolerance_half ?? full;
      points = delta < full || sameDistance(delta, full) ? 2 : delta < half || sameDistance(delta, half) ? 1 : 0;
      bonus = Number(closest !== null && sameDistance(delta, closest));
    }
    return { participant_id: answer.participant_id, points, bonus };
  });
}

export function peopleLeaderboard(people: string[], questions: Question[], answers: Answer[]) {
  const totals = new Map(people.map(id => [id, 0]));
  for (const question of questions) for (const row of questionScores(question, answers)) {
    if (totals.has(row.participant_id)) totals.set(row.participant_id, totals.get(row.participant_id)! + row.points + row.bonus);
  }
  const sorted = [...totals].map(([id, total]) => ({ id, total })).sort((a, b) => b.total - a.total);
  let rank = 0;
  return sorted.map((entry, index) => {
    if (index === 0 || sorted[index - 1].total !== entry.total) rank = index + 1;
    return { ...entry, rank };
  });
}

function winners<T extends { id: string }>(entries: T[], score: (entry: T) => number | null, lowest = false) {
  let best = lowest ? Infinity : -Infinity;
  let ids: string[] = [];
  for (const entry of entries) {
    const value = score(entry);
    if (value === null) continue;
    if ((lowest && value < best) || (!lowest && value > best)) { best = value; ids = [entry.id]; }
    else if (value === best) ids.push(entry.id);
  }
  return ids;
}

export function awards(beers: BeerRef[], categories: Category[], ratings: Rating[], people: string[], questions: Question[], answers: Answer[]) {
  const results = beerResults(beers, categories, ratings);
  const leader = results.find(beer => beer.score !== null);
  const eligible = beers.length ? people.flatMap(id => {
    const valid = ratings.filter(r => r.participant_id === id && beers.some(beer => beer.id === r.beer_id)
      && valuesFor([r], 'overall').length);
    if (new Set(valid.map(r => r.beer_id)).size < Math.ceil(beers.length / 2)) return [];
    return [{ id, mean: average(valuesFor(valid, 'overall')), deviation: average(valid.flatMap(r => {
      const overall = results.find(beer => beer.id === r.beer_id)?.overall_avg;
      return overall == null ? [] : [Math.abs(r.scores.overall - overall)];
    })) }];
  }) : [];
  const eligiblePeople = eligible.map(person => person.id);
  // Keep everyone in the closest-guess calculation, even if they cannot win a title.
  const quiz = peopleLeaderboard(people, questions, answers).filter(person => eligiblePeople.includes(person.id));
  return {
    beer_of_year: leader ? results.filter(b => b.score === leader.score && b.overall_avg === leader.overall_avg).map(b => b.id) : [],
    best_category: Object.fromEntries(categories.filter(c => c.enabled).map(c => [c.key, winners(results, beer => beer.category_avg[c.key])])),
    controversial: winners(results, beer => beer.controversy),
    quiz: winners(quiz, person => person.total > 0 ? person.total : null),
    whisperer: winners(eligible, person => person.deviation, true),
    maverick: winners(eligible, person => person.deviation),
    generous: winners(eligible, person => person.mean),
    harshest: winners(eligible, person => person.mean, true),
  };
}
