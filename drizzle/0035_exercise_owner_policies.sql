-- O exercício gravado precisa ser do catálogo (owner_user_id nulo) ou do próprio usuário. Até aqui só o código conferia;
-- as policies olhavam apenas o dono da linha. Só o WITH CHECK muda: leitura e exclusão continuam com o mesmo USING.
ALTER POLICY routine_exercises_own ON "routine_exercises"
  WITH CHECK (
    EXISTS (SELECT 1 FROM "routine_days" d JOIN "routines" r ON r.id = d.routine_id WHERE d.id = day_id AND r.user_id = app_user_id())
    AND EXISTS (SELECT 1 FROM "exercises" e WHERE e.id = exercise_id AND (e.owner_user_id IS NULL OR e.owner_user_id = app_user_id()))
  );--> statement-breakpoint
ALTER POLICY set_entries_own ON "set_entries"
  WITH CHECK (
    EXISTS (SELECT 1 FROM "sessions" s WHERE s.id = session_id AND s.user_id = app_user_id())
    AND EXISTS (SELECT 1 FROM "exercises" e WHERE e.id = exercise_id AND (e.owner_user_id IS NULL OR e.owner_user_id = app_user_id()))
  );--> statement-breakpoint
ALTER POLICY set_targets_own ON "set_targets"
  WITH CHECK (
    user_id = app_user_id()
    AND EXISTS (SELECT 1 FROM "exercises" e WHERE e.id = exercise_id AND (e.owner_user_id IS NULL OR e.owner_user_id = app_user_id()))
  );--> statement-breakpoint
ALTER POLICY set_position_removals_insert_own ON "set_position_removals"
  WITH CHECK (
    user_id = app_user_id()
    AND EXISTS (SELECT 1 FROM "exercises" e WHERE e.id = exercise_id AND (e.owner_user_id IS NULL OR e.owner_user_id = app_user_id()))
  );
