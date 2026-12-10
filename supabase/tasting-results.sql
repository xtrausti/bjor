begin;

create function public.tv_price_option(label text) returns numeric
language sql immutable strict set search_path = pg_catalog
as $$
  select case when label ~* '^[[:space:]]*([0-9]{1,3}(\.[0-9]{3})+|[0-9]{1,9})[[:space:]]*(kr\.?)?[[:space:]]*$'
    and char_length(label) <= 40 then regexp_replace(label,'[^0-9]','','g')::numeric end
$$;

create function public.tv_tasting_results(p_event uuid) returns jsonb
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
      round(avg((r.scores->>(c.value->>'key'))::numeric),1) as average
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

revoke execute on function public.tv_price_option(text),public.tv_tasting_results(uuid) from public,anon,authenticated;

create or replace function public.admin_upsert_beer(p_session text,p_beer jsonb) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare ev uuid := b_active(); target uuid := nullif(p_beer->>'id','')::uuid; pos int := (p_beer->>'position')::int;
  strength numeric := (p_beer->>'abv')::numeric; price int := (p_beer->>'price_isk')::int;
begin
  perform admin_check(p_session);
  perform 1 from events where id=ev for update;
  if pos is null or pos not between 1 and 200 or char_length(btrim(coalesce(p_beer->>'name',''))) not between 1 and 100
    or (strength is not null and not strength between 0 and 100) or (price is not null and price < 0)
    or char_length(coalesce(p_beer->>'description','')) > 500
    or char_length(coalesce(p_beer->>'image_url','')) > 1000
    or (coalesce(p_beer->>'image_url','') <> '' and p_beer->>'image_url' !~* '^https://')
  then raise exception 'invalid_beer'; end if;
  if exists(select 1 from beers where event_id=ev and position=pos and id is distinct from target)
  then raise exception 'duplicate_position'; end if;
  if target is null then
    insert into beers(event_id, position, name, voting_open)
      select ev,pos,btrim(p_beer->>'name'),e.simple_ballot and e.phase='tasting' from events e where e.id=ev
      returning id into target;
  end if;
  update beers set position=pos,name=btrim(p_beer->>'name'),brewery=nullif(btrim(p_beer->>'brewery'),''),
    style=nullif(btrim(p_beer->>'style'),''),abv=strength,price_isk=price,
    description=nullif(btrim(p_beer->>'description'),''),image_url=nullif(btrim(p_beer->>'image_url'),'')
    where id=target and event_id=ev;
  if not found then raise exception 'beer_unavailable'; end if;
  return target;
end;
$$;

create or replace function public.admin_set_display(p_session text,p_mode text,p_payload jsonb) returns void
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare ev uuid := b_active(); normalized jsonb := coalesce(p_payload,'{}');
begin
  perform admin_check(p_session);
  if p_mode is null or p_mode not in ('welcome','voting_status','beer_result','leaderboard_beers','award',
    'leaderboard_people','question_result','message','blank','tasting_results')
    or jsonb_typeof(normalized)<>'object' or octet_length(normalized::text)>100000
    or normalized::text ~ '"(secret_token|token|token_hash|password_hash|session)"[[:space:]]*:'
  then raise exception 'invalid_display'; end if;
  if p_mode='tasting_results' then
    if not exists(select 1 from events where id=ev and phase='results') then raise exception 'results_unavailable'; end if;
    normalized := '{}';
  end if;
  if p_mode='question_result' and not exists(select 1 from questions q join events e on e.id=q.event_id
    where e.id=ev and q.id::text=normalized->>'question_id' and (not q.is_open or e.phase='results'))
  then raise exception 'question_open'; end if;
  if p_mode='message' then normalized := jsonb_build_object('text',left(coalesce(normalized->>'text',''),240)); end if;
  insert into display_state(event_id,mode,payload,updated_at) values(ev,p_mode,normalized,clock_timestamp())
    on conflict(event_id) do update set mode=excluded.mode,payload=excluded.payload,updated_at=excluded.updated_at;
end;
$$;

create or replace function public.admin_set_phase(p_session text,p_phase text,p_summaries jsonb default '[]') returns void
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare ev uuid := b_active(); simple boolean;
begin
  perform admin_check(p_session);
  if p_phase is null or p_phase not in ('lobby','tasting','results') then raise exception 'invalid_settings'; end if;
  update events set phase=p_phase,general_questions_open=false where id=ev returning simple_ballot into simple;
  if simple then
    update beers set voting_open=(p_phase='tasting') where event_id=ev;
    update questions set is_open=(p_phase='tasting' and beer_id is not null) where event_id=ev;
    if p_phase='results' then
      perform admin_set_display(p_session,'tasting_results','{}');
    elsif p_phase='lobby' or exists(select 1 from display_state where event_id=ev and mode='tasting_results') then
      perform admin_set_display(p_session,'welcome','{}');
    end if;
  end if;
  if p_phase='results' then
    delete from quiz_summaries s using participants p where p.id=s.participant_id and p.event_id=ev;
    insert into quiz_summaries(participant_id,points,rank)
      select p.id,x.points,x.rank from jsonb_to_recordset(p_summaries) x(id uuid,points int,rank int)
      join participants p on p.id=x.id and p.event_id=ev;
  end if;
end;
$$;

create or replace function public.tv_get_display() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare ev events; d display_state; display_mode text; data jsonb; beer uuid; people jsonb;
begin
  select * into ev from events where is_active;
  if not found then return '{"mode":"blank","version":"empty","data":{}}'; end if;
  select * into d from display_state where event_id=ev.id;
  display_mode := coalesce(d.mode,'welcome');
  if display_mode='tasting_results' and ev.phase <> 'results' then display_mode := 'welcome'; end if;
  if display_mode='tasting_results' then
    data := tv_tasting_results(ev.id);
  elsif display_mode='welcome' then
    select coalesce(jsonb_agg(jsonb_build_object('name',p.name,'avatar',p.avatar) order by p.created_at,p.id),'[]')
      into people from participants p where p.event_id=ev.id;
    data := jsonb_build_object('title',ev.name,'join_code',ev.join_code,'people',people);
  elsif display_mode='voting_status' then
    select id into beer from beers where event_id=ev.id and id=ev.active_beer_id;
    select coalesce(jsonb_agg(jsonb_build_object('name',p.name,'avatar',p.avatar,'done',
      exists(select 1 from ratings r where r.participant_id=p.id and r.beer_id=beer
        and exists(select 1 from jsonb_array_elements(ev.categories) c where c->'enabled'='true')
        and not exists(select 1 from jsonb_array_elements(ev.categories) c where c->'enabled'='true' and not (r.scores ? (c->>'key')))))
      order by p.created_at,p.id),'[]') into people from participants p where p.event_id=ev.id;
    data := jsonb_build_object('beer',(select jsonb_build_object('name',b.name,'position',b.position,'brewery',b.brewery,
      'style',b.style,'abv',b.abv,'image_url',b.image_url) from beers b where id=beer),
      'people',people);
  elsif display_mode='question_result' and not exists(select 1 from questions q where q.event_id=ev.id
    and q.id::text=d.payload->>'question_id' and (not q.is_open or ev.phase='results')) then
    display_mode := 'blank'; data := '{}';
  elsif display_mode='blank' then data := '{}';
  else data := coalesce(d.payload,'{}');
  end if;
  return jsonb_build_object('mode',display_mode,'version',md5(display_mode||coalesce(d.updated_at::text,'')||data::text),'data',data);
end;
$$;

-- Existing simultaneous tastings gain the same open ballots as a newly started one.
update public.events set general_questions_open=false where is_active and simple_ballot and phase='tasting';
update public.beers b set voting_open=true
from public.events e where e.id=b.event_id and e.is_active and e.simple_ballot and e.phase='tasting';
update public.questions q set is_open=(q.beer_id is not null)
from public.events e where e.id=q.event_id and e.is_active and e.simple_ballot and e.phase='tasting';

commit;
