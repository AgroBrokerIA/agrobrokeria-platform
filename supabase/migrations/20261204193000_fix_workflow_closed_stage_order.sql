-- Keep the operation status synchronized with the actual terminal workflow stage.
-- The active grain workflow has nine stages; stage 9 is "Cerrada".
create or replace function public.sincronizar_estado_operacion_desde_workflow()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_orden integer;
begin
  select orden
    into v_orden
  from public.workflow_etapas
  where id = new.etapa_actual_id
    and workflow_id = new.workflow_id;

  if v_orden = 9 then
    update public.operaciones
       set estado = 'CERRADA',
           actualizada_en = now()
     where id = new.operacion_id
       and estado <> 'CERRADA';
  end if;

  return new;
end;
$function$;
