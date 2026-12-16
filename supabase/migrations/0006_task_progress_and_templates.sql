-- ============================================================================
-- WorkSphere Migration 0006: Task Progress Percentage & Template Seed Polish
-- ============================================================================

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS progress_percent integer NOT NULL DEFAULT 0
  CHECK (progress_percent BETWEEN 0 AND 100);

-- Keep progress_percent = 100 when completed
CREATE OR REPLACE FUNCTION public.sync_task_progress_on_complete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status = 'completed' THEN
    NEW.progress_percent := 100;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tasks_sync_progress ON public.tasks;
CREATE TRIGGER trg_tasks_sync_progress
  BEFORE INSERT OR UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.sync_task_progress_on_complete();
