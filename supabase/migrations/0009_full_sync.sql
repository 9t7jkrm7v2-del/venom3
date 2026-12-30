-- VENOM 3.0 — Stage 2, part 3: full sync. A user's own data follows them to a new phone.
-- Changes one rule only: the list of record types trainee_records accepts gets longer.
-- No data is deleted or changed; the permissions (who reads / writes) stay exactly as they are.
alter table public.trainee_records drop constraint if exists trainee_records_tbl_check;
alter table public.trainee_records add constraint trainee_records_tbl_check check (tbl in (
  'sessions', 'sets', 'foodLogs', 'days', 'weights', 'measurements', 'cardio', 'recovery', 'checkins',
  -- new: tasks, calendar events, saved meals, recipes, competitions, the user's own supplements / plans / menus
  -- (not the coach's), and profile settings (goals, height, units …)
  'tasks', 'events', 'savedMeals', 'recipes', 'competitions', 'supplements', 'programs', 'mealPlans', 'profile'));
