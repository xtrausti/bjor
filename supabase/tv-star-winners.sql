begin;

-- Keep exact averages for category comparisons; the TV formats them for display.
create or replace function public.tv_tasting_results(p_event uuid) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp
as $$
  with price_question as (
    select distinct on (q.beer_id) q.id,q.beer_id,q.type,q.options,
      case when q.type='numeric' then q.correct_number
        else tv_price_option(q.options->>q.correct_option) end as correct_price
    from questions q
    where q.event_id=p_event and q.beer_id is not null and q.type in ('multiple_choice','numeric')
      and q.prompt ~* '^([c][[:space:].:–-]+)?(hvað kostar|hvert er verðið)([[:space:]?]|$)'
    order by q.beer_id,q.position,q.id
  ), price_guesses as (
    select q.beer_id,avg(g.value) as average,count(g.value) as count
    from price_question q join answers a on a.question_id=q.id
    cross join lateral (select case when q.type='numeric' then a.number_value
      else tv_price_option(q.options->>a.option_index) end as value) g
    where g.value > 0 group by q.beer_id
  ), category_scores as (
    select b.id,c.ordinality,
      case when e.simple_ballot and c.value->>'key'='look' then 'Umbúðir'
           when e.simple_ballot and c.value->>'key'='overall' then 'Bragð'
           else c.value->>'label' end as label,
      avg((r.scores->>(c.value->>'key'))::numeric) as average
    from beers b join events e on e.id=b.event_id
    cross join lateral jsonb_array_elements(e.categories) with ordinality c(value,ordinality)
    left join ratings r on r.beer_id=b.id and jsonb_typeof(r.scores->(c.value->>'key'))='number'
    where e.id=p_event and c.value->'enabled'='true'::jsonb
    group by b.id,c.ordinality,c.value,e.simple_ballot
  ), result_rows as (
    select b.position,b.name,b.image_url,
      coalesce((select jsonb_agg(jsonb_build_object('label',s.label,'average',s.average) order by s.ordinality)
        from category_scores s where s.id=b.id),'[]') as stars,
      q.id is not null as has_price_question,
      coalesce(g.count,0) as guess_count,round(g.average,1) as guess_average,
      coalesce(q.correct_price,b.price_isk) as correct_price,
      round((g.average-coalesce(q.correct_price,b.price_isk))*100/nullif(coalesce(q.correct_price,b.price_isk),0),1) as deviation
    from beers b left join price_question q on q.beer_id=b.id
    left join price_guesses g on g.beer_id=b.id
    where b.event_id=p_event
  )
  select jsonb_build_object('beers',coalesce(jsonb_agg(to_jsonb(r) order by r.position),'[]'))
  from result_rows r
$$;

commit;
