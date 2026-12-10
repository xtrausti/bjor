import { describe, expect, it } from 'vitest';
import { awards, beerResults, peopleLeaderboard, questionScores } from '../src/lib/scoring';
import type { Rating } from '../src/lib/scoring';

const beers = ['a', 'b', 'c'].map((id, i) => ({ id, position: i + 1 }));
const categories = [{ key: 'overall', enabled: true }, { key: 'taste', enabled: true }, { key: 'finish', enabled: false }];
const rate = (beer_id: string, participant_id: string, scores: Rating['scores'], tags: string[] = []) => ({ beer_id, participant_id, scores, tags });

describe('scoring', () => {
  it('weights category averages equally, ignores disabled fields, and uses population deviation', () => {
    const [beer] = beerResults(beers, categories, [
      rate('a', 'x', { overall: 5, taste: 1, finish: 5 }, ['Malt']),
      rate('a', 'y', { overall: 3 }, ['Malt', 'Kaffi']),
    ]);
    expect(beer).toMatchObject({ id: 'a', score: 2.5, overall_avg: 4, category_avg: { overall: 4, taste: 1 }, controversy: 1, tags: [{ tag: 'Malt', count: 2 }, { tag: 'Kaffi', count: 1 }] });
    expect(beer.category_avg).not.toHaveProperty('finish');
  });
  it('breaks equal beer scores by overall average', () => {
    expect(beerResults(beers, categories, [rate('a', 'x', { overall: 3, taste: 5 }), rate('b', 'x', { overall: 5, taste: 3 })]).map(b => b.id))
      .toEqual(['b', 'a', 'c']);
  });
  it('awards numeric tolerance and every tied closest bonus', () => {
    const rows = questionScores({ id: 'q', type: 'numeric', correct_number: 100, tolerance_full: 5, tolerance_half: 10 },
      [95, 105, 110, 111].map((number_value, i) => ({ question_id: 'q', participant_id: String(i), number_value })));
    expect(rows.map(a => [a.points, a.bonus])).toEqual([[2, 1], [2, 1], [1, 0], [0, 0]]);
  });
  it('scores boolean false and multiple choice zero while giving no points for opinions', () => {
    const answers = [
      { question_id: 'bool', participant_id: 'a', bool_value: false },
      { question_id: 'opt', participant_id: 'b', option_index: 0 },
      { question_id: 'poll', participant_id: 'c', option_index: 0 },
    ];
    const results = peopleLeaderboard(['a','b','c'], [
      { id: 'bool', type: 'boolean', correct_bool: false },
      { id: 'opt', type: 'multiple_choice', correct_option: 0 },
      { id: 'poll', type: 'multiple_choice' },
    ], answers);
    expect(results.map(p => [p.total, p.rank])).toEqual([[1, 1], [1, 1], [0, 3]]);
  });
  it('keeps people below half the beers out of titles and reports empty results', () => {
    const scores = [rate('a', 'x', { overall: 2 }), rate('b', 'x', { overall: 2 }), rate('a', 'y', { overall: 5 })];
    const result = awards(beers, categories, scores, ['x', 'y'], [], []);
    expect(result.generous).toEqual(['x']);
    expect(result.quiz).toEqual([]);
    expect(awards([], categories, [], ['x'], [], []).whisperer).toEqual([]);
    expect(beerResults(beers, categories, []).every(b => b.score === null && b.controversy === null)).toBe(true);
  });
});
