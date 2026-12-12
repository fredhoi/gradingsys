-- ============================================================================
-- 多組別才藝比賽實時評分系統 — Supabase (PostgreSQL + RLS) 核心資料庫 Schema
-- 遵守規範：
--   1. 全組統一評分項目與權重（總和 100%），嚴禁個別參賽者權重
--   2. 單一評審防重複提交與即時鎖定（不可修改/刪除）
--   3. 多組別資料隔離（複合外鍵）與歷史紀錄永久保存
--   4. 匿名評審身分與即時進度狀態追蹤
--   5. 支援於 Supabase SQL Editor 重複執行（Idempotent）
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. 管理員白名單與權限輔助函式
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_users (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_competition_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT
    coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false)
    OR EXISTS (
      SELECT 1
      FROM public.admin_users au
      WHERE au.user_id = auth.uid()
    );
$$;

-- ----------------------------------------------------------------------------
-- 2. 比賽組別主表（多組別隔離與狀態機）
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.competition_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_name text NOT NULL UNIQUE CHECK (char_length(btrim(group_name)) > 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'settled')),
  judge_count integer NOT NULL DEFAULT 0 CHECK (judge_count >= 0),
  bonus_presets jsonb NOT NULL DEFAULT '[]'::jsonb,
  enable_class_participation boolean NOT NULL DEFAULT false,
  class_participation_max_points numeric(6,2) NOT NULL DEFAULT 5 CHECK (class_participation_max_points > 0),
  sort_order integer NOT NULL DEFAULT 0,
  settled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.competition_groups
  ADD COLUMN IF NOT EXISTS judge_count integer NOT NULL DEFAULT 0;
ALTER TABLE public.competition_groups
  ADD COLUMN IF NOT EXISTS bonus_presets jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.competition_groups
  ADD COLUMN IF NOT EXISTS enable_class_participation boolean NOT NULL DEFAULT false;
ALTER TABLE public.competition_groups
  ADD COLUMN IF NOT EXISTS class_participation_max_points numeric(6,2) NOT NULL DEFAULT 5;
ALTER TABLE public.competition_groups
  ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_competition_groups_status
  ON public.competition_groups (status);
CREATE INDEX IF NOT EXISTS idx_competition_groups_sort_order
  ON public.competition_groups (sort_order ASC, created_at ASC);

-- ----------------------------------------------------------------------------
-- 3. 組別統一評分項目與權重（嚴禁個別參賽者權重）
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.group_criteria (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.competition_groups(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(btrim(name)) > 0),
  weight numeric(5,2) NOT NULL CHECK (weight > 0 AND weight <= 100),
  description text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (group_id, id),
  UNIQUE (group_id, name)
);

ALTER TABLE public.group_criteria
  ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_group_criteria_group_id
  ON public.group_criteria (group_id, sort_order);

-- ----------------------------------------------------------------------------
-- 4. 組別單項最高分獎設定（透過複合外鍵強制綁定同組評分項目）
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.special_awards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.competition_groups(id) ON DELETE RESTRICT,
  award_name text NOT NULL CHECK (char_length(btrim(award_name)) > 0),
  criterion_id uuid NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (group_id, award_name),
  CONSTRAINT fk_special_awards_group_criterion
    FOREIGN KEY (group_id, criterion_id)
    REFERENCES public.group_criteria(group_id, id)
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_special_awards_group_id
  ON public.special_awards (group_id, sort_order);

-- ----------------------------------------------------------------------------
-- 5. 參賽者名單（對應 CSV：參賽編號、姓名/班級、表演項目）
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.competition_groups(id) ON DELETE RESTRICT,
  participant_code text NOT NULL CHECK (char_length(btrim(participant_code)) > 0),
  name_or_class text NOT NULL CHECK (char_length(btrim(name_or_class)) > 0),
  performance_item text NOT NULL CHECK (char_length(btrim(performance_item)) > 0),
  display_order integer NOT NULL DEFAULT 0,
  admin_bonuses jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_overtime boolean NOT NULL DEFAULT false,
  total_class_size integer CHECK (total_class_size IS NULL OR total_class_size > 0),
  actual_attendance integer CHECK (actual_attendance IS NULL OR actual_attendance >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (group_id, id),
  UNIQUE (group_id, participant_code)
);

ALTER TABLE public.participants
  ADD COLUMN IF NOT EXISTS admin_bonuses jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.participants
  ADD COLUMN IF NOT EXISTS is_overtime boolean NOT NULL DEFAULT false;
ALTER TABLE public.participants
  ADD COLUMN IF NOT EXISTS total_class_size integer;
ALTER TABLE public.participants
  ADD COLUMN IF NOT EXISTS actual_attendance integer;

CREATE INDEX IF NOT EXISTS idx_participants_group_order
  ON public.participants (group_id, display_order, participant_code);

-- ----------------------------------------------------------------------------
-- 6. 匿名評審席次與狀態追蹤
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.group_judges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.competition_groups(id) ON DELETE RESTRICT,
  auth_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  judge_code text NOT NULL CHECK (char_length(btrim(judge_code)) > 0),
  display_label text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'completed', 'revoked')),
  joined_at timestamptz,
  last_active_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (group_id, id),
  UNIQUE (group_id, judge_code)
);

-- 同一組別內，一個匿名登入會話僅能綁定一個評審席次
CREATE UNIQUE INDEX IF NOT EXISTS idx_group_judges_unique_auth_per_group
  ON public.group_judges (group_id, auth_user_id)
  WHERE auth_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_group_judges_group_status
  ON public.group_judges (group_id, status);

-- ----------------------------------------------------------------------------
-- 7. 評分提交主表（單一評審對單一參賽者僅能提交一次且立即鎖定）
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.score_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.competition_groups(id) ON DELETE RESTRICT,
  participant_id uuid NOT NULL,
  judge_id uuid NOT NULL,
  weighted_total numeric(6,2) NOT NULL CHECK (weighted_total >= 1 AND weighted_total <= 100),
  is_locked boolean NOT NULL DEFAULT true CHECK (is_locked = true),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  locked_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (group_id, id),
  UNIQUE (group_id, participant_id, judge_id),
  CONSTRAINT fk_score_submissions_participant
    FOREIGN KEY (group_id, participant_id)
    REFERENCES public.participants(group_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_score_submissions_judge
    FOREIGN KEY (group_id, judge_id)
    REFERENCES public.group_judges(group_id, id)
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_score_submissions_group_participant
  ON public.score_submissions (group_id, participant_id);
CREATE INDEX IF NOT EXISTS idx_score_submissions_group_judge
  ON public.score_submissions (group_id, judge_id);

-- ----------------------------------------------------------------------------
-- 8. 評分明細表（單項分數 1-100 與當下權重快照）
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.score_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL,
  submission_id uuid NOT NULL,
  criterion_id uuid NOT NULL,
  criterion_name text NOT NULL CHECK (char_length(btrim(criterion_name)) > 0),
  weight_snapshot numeric(5,2) NOT NULL CHECK (weight_snapshot > 0 AND weight_snapshot <= 100),
  score numeric(5,2) NOT NULL CHECK (score >= 1 AND score <= 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (submission_id, criterion_id),
  CONSTRAINT fk_score_items_submission
    FOREIGN KEY (group_id, submission_id)
    REFERENCES public.score_submissions(group_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_score_items_criterion
    FOREIGN KEY (group_id, criterion_id)
    REFERENCES public.group_criteria(group_id, id)
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_score_items_submission
  ON public.score_items (submission_id);

-- ----------------------------------------------------------------------------
-- 9. 結算歷史快照表（永久保存結算名次與獎項）
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.settlement_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.competition_groups(id) ON DELETE RESTRICT,
  participant_id uuid NOT NULL,
  participant_code text NOT NULL,
  participant_name text NOT NULL,
  performance_item text NOT NULL,
  judge_count integer NOT NULL CHECK (judge_count >= 0),
  is_trimmed boolean NOT NULL,
  dropped_low numeric(6,2),
  dropped_high numeric(6,2),
  judges_average numeric(6,2),
  admin_bonus_total numeric(6,2) NOT NULL DEFAULT 0,
  admin_bonus_detail text NOT NULL DEFAULT '',
  overtime_penalty numeric(6,2) NOT NULL DEFAULT 0,
  final_average numeric(6,2),
  rank_number integer,
  rank_label text NOT NULL,
  awards jsonb NOT NULL DEFAULT '[]'::jsonb,
  criterion_averages jsonb NOT NULL DEFAULT '{}'::jsonb,
  judges_breakdown text NOT NULL DEFAULT '',
  settled_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (group_id, participant_id),
  CONSTRAINT fk_settlement_results_participant
    FOREIGN KEY (group_id, participant_id)
    REFERENCES public.participants(group_id, id)
    ON DELETE RESTRICT
);

ALTER TABLE public.settlement_results
  ADD COLUMN IF NOT EXISTS judges_average numeric(6,2);
ALTER TABLE public.settlement_results
  ADD COLUMN IF NOT EXISTS admin_bonus_total numeric(6,2) NOT NULL DEFAULT 0;
ALTER TABLE public.settlement_results
  ADD COLUMN IF NOT EXISTS admin_bonus_detail text NOT NULL DEFAULT '';
ALTER TABLE public.settlement_results
  ADD COLUMN IF NOT EXISTS overtime_penalty numeric(6,2) NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_settlement_results_group_rank
  ON public.settlement_results (group_id, rank_number NULLS LAST, participant_code);

-- ----------------------------------------------------------------------------
-- 9.5 系統設定表（持久化 Google Apps Script Webhook URL 等跨裝置設定）
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.app_settings (
  key text PRIMARY KEY CHECK (char_length(btrim(key)) > 0),
  value text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 9.6 全場統一評審人數設定表（單列 id = 1，套用至所有比賽組別）
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.competition_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  judge_count integer NOT NULL DEFAULT 3 CHECK (judge_count >= 1 AND judge_count <= 50),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.competition_settings (id, judge_count)
VALUES (1, 3)
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 10. 匿名評審即時進度檢視（View）
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.judge_group_progress AS
SELECT
  gj.id AS judge_id,
  gj.group_id,
  gj.judge_code,
  gj.display_label,
  gj.status,
  gj.joined_at,
  gj.last_active_at,
  gj.completed_at,
  (SELECT count(*)::integer FROM public.participants p WHERE p.group_id = gj.group_id) AS total_participants,
  (SELECT count(*)::integer FROM public.score_submissions ss WHERE ss.group_id = gj.group_id AND ss.judge_id = gj.id) AS scored_count
FROM public.group_judges gj;

-- ----------------------------------------------------------------------------
-- 11. 資料庫完整性與不可變保護觸發器（Triggers）
-- ----------------------------------------------------------------------------

-- 11.1 比賽組別禁止刪除、已結算不可逆轉、開放前須驗證權重總和 100%
CREATE OR REPLACE FUNCTION public.guard_competition_groups()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_weight_sum numeric(8,2);
  v_criteria_count integer;
BEGIN
  IF current_setting('gradingsys.allow_admin_maintenance', true) = 'on' THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Historical competition groups cannot be deleted (group_id: %)', OLD.id;
  END IF;

  IF OLD.status = 'settled' THEN
    RAISE EXCEPTION 'Settled competition group (%) is permanently locked and cannot be modified', OLD.id;
  END IF;

  IF NEW.status = 'active' AND OLD.status <> 'active' THEN
    SELECT count(*), coalesce(sum(gc.weight), 0)
      INTO v_criteria_count, v_weight_sum
      FROM public.group_criteria gc
      WHERE gc.group_id = NEW.id;

    IF v_criteria_count = 0 OR v_weight_sum <> 100.00 THEN
      RAISE EXCEPTION 'Group (%) cannot become active: criteria weights must sum to 100%% (current: %)', NEW.id, v_weight_sum;
    END IF;
  END IF;

  IF NEW.status = 'settled' AND OLD.status <> 'settled' THEN
    NEW.settled_at := coalesce(NEW.settled_at, now());
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_competition_groups ON public.competition_groups;
CREATE TRIGGER trg_guard_competition_groups
  BEFORE UPDATE OR DELETE ON public.competition_groups
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_competition_groups();

-- 11.2 組別開放評分或已有評分紀錄後，嚴禁修改評分項目或權重
CREATE OR REPLACE FUNCTION public.guard_group_criteria_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_group_id uuid;
  v_group_status text;
BEGIN
  IF current_setting('gradingsys.allow_admin_maintenance', true) = 'on' THEN
    RETURN coalesce(NEW, OLD);
  END IF;

  v_group_id := coalesce(NEW.group_id, OLD.group_id);

  SELECT cg.status INTO v_group_status
    FROM public.competition_groups cg
    WHERE cg.id = v_group_id;

  IF v_group_status IS NULL THEN
    RAISE EXCEPTION 'Competition group (%) not found', v_group_id;
  END IF;

  IF v_group_status <> 'draft' THEN
    RAISE EXCEPTION 'Criteria cannot be modified once group (%) is %', v_group_id, v_group_status;
  END IF;

  RETURN coalesce(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_group_criteria_mutation ON public.group_criteria;
CREATE TRIGGER trg_guard_group_criteria_mutation
  BEFORE INSERT OR UPDATE OR DELETE ON public.group_criteria
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_group_criteria_mutation();

-- 11.3 延遲約束觸發器：同一交易結束時若該組存在評分項目，總和必須為 100%
CREATE OR REPLACE FUNCTION public.verify_group_criteria_weight_sum()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_group_id uuid;
  v_count integer;
  v_sum numeric(8,2);
BEGIN
  v_group_id := coalesce(NEW.group_id, OLD.group_id);

  SELECT count(*), coalesce(sum(gc.weight), 0)
    INTO v_count, v_sum
    FROM public.group_criteria gc
    WHERE gc.group_id = v_group_id;

  IF v_count > 0 AND v_sum <> 100.00 THEN
    RAISE EXCEPTION 'Group (%) criteria weights must sum to 100%% (got %)', v_group_id, v_sum;
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_verify_group_criteria_weight_sum ON public.group_criteria;
CREATE CONSTRAINT TRIGGER trg_verify_group_criteria_weight_sum
  AFTER INSERT OR UPDATE OR DELETE ON public.group_criteria
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION public.verify_group_criteria_weight_sum();

-- 11.4 單項獎與參賽者在結算後不可修改或刪除
CREATE OR REPLACE FUNCTION public.guard_group_children_on_settled()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_group_id uuid;
  v_status text;
BEGIN
  IF current_setting('gradingsys.allow_admin_maintenance', true) = 'on' THEN
    RETURN coalesce(NEW, OLD);
  END IF;

  v_group_id := coalesce(NEW.group_id, OLD.group_id);

  SELECT cg.status INTO v_status
    FROM public.competition_groups cg
    WHERE cg.id = v_group_id;

  IF v_status = 'settled' THEN
    RAISE EXCEPTION 'Cannot modify or delete records in settled group (%)', v_group_id;
  END IF;

  RETURN coalesce(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_special_awards_settled ON public.special_awards;
CREATE TRIGGER trg_guard_special_awards_settled
  BEFORE INSERT OR UPDATE OR DELETE ON public.special_awards
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_group_children_on_settled();

DROP TRIGGER IF EXISTS trg_guard_participants_settled ON public.participants;
CREATE TRIGGER trg_guard_participants_settled
  BEFORE INSERT OR UPDATE OR DELETE ON public.participants
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_group_children_on_settled();

-- 11.5 評分送出驗證與永久鎖定（不可修改/刪除）
CREATE OR REPLACE FUNCTION public.guard_score_submission_insert()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_group_status text;
  v_judge_status text;
BEGIN
  SELECT cg.status INTO v_group_status
    FROM public.competition_groups cg
    WHERE cg.id = NEW.group_id;

  IF v_group_status <> 'active' THEN
    RAISE EXCEPTION 'Scores can only be submitted when group (%) is active (current: %)', NEW.group_id, v_group_status;
  END IF;

  SELECT gj.status INTO v_judge_status
    FROM public.group_judges gj
    WHERE gj.id = NEW.judge_id AND gj.group_id = NEW.group_id;

  IF v_judge_status IS NULL OR v_judge_status = 'revoked' THEN
    RAISE EXCEPTION 'Judge (%) is not authorized to submit scores for group (%)', NEW.judge_id, NEW.group_id;
  END IF;

  NEW.is_locked := true;
  NEW.submitted_at := coalesce(NEW.submitted_at, now());
  NEW.locked_at := coalesce(NEW.locked_at, now());
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_score_submission_insert ON public.score_submissions;
CREATE TRIGGER trg_guard_score_submission_insert
  BEFORE INSERT ON public.score_submissions
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_score_submission_insert();

CREATE OR REPLACE FUNCTION public.prevent_immutable_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_setting('gradingsys.allow_judge_seat_cleanup', true) = 'on'
     OR current_setting('gradingsys.allow_admin_maintenance', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Immutable record in table % cannot be updated or deleted', TG_TABLE_NAME;
END;
$$;

DROP TRIGGER IF EXISTS trg_immutable_score_submissions ON public.score_submissions;
CREATE TRIGGER trg_immutable_score_submissions
  BEFORE UPDATE OR DELETE ON public.score_submissions
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_immutable_mutation();

DROP TRIGGER IF EXISTS trg_immutable_score_items ON public.score_items;
CREATE TRIGGER trg_immutable_score_items
  BEFORE UPDATE OR DELETE ON public.score_items
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_immutable_mutation();

DROP TRIGGER IF EXISTS trg_immutable_settlement_results ON public.settlement_results;
CREATE TRIGGER trg_immutable_settlement_results
  BEFORE UPDATE OR DELETE ON public.settlement_results
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_immutable_mutation();

-- 11.6 score_items 寫入前強制驗證與全組統一標準完全一致（杜絕個別權重）
CREATE OR REPLACE FUNCTION public.guard_score_item_insert()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_criterion public.group_criteria%ROWTYPE;
BEGIN
  SELECT gc.* INTO v_criterion
    FROM public.group_criteria gc
    WHERE gc.id = NEW.criterion_id AND gc.group_id = NEW.group_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Criterion (%) does not belong to group (%)', NEW.criterion_id, NEW.group_id;
  END IF;

  IF NEW.weight_snapshot <> v_criterion.weight OR NEW.criterion_name <> v_criterion.name THEN
    RAISE EXCEPTION 'Score item must strictly match unified group criterion (%) and weight (%)', v_criterion.name, v_criterion.weight;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_score_item_insert ON public.score_items;
CREATE TRIGGER trg_guard_score_item_insert
  BEFORE INSERT ON public.score_items
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_score_item_insert();

-- ----------------------------------------------------------------------------
-- 12. 安全原子化 RPC 函式
-- ----------------------------------------------------------------------------

-- 12.1 儲存組別統一評分項目（僅限 draft 狀態，整組取代並驗證總和 100%）
CREATE OR REPLACE FUNCTION public.save_group_criteria(
  p_group_id uuid,
  p_criteria jsonb
)
RETURNS SETOF public.group_criteria
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_item jsonb;
  v_idx integer := 0;
  v_name text;
  v_weight numeric(5,2);
  v_description text;
  v_sort integer;
  v_keep_names text[] := ARRAY[]::text[];
  v_existing_id uuid;
BEGIN
  IF NOT (auth.role() = 'anon' OR public.is_competition_admin()) THEN
    RAISE EXCEPTION 'Only competition admins can configure criteria';
  END IF;

  IF jsonb_typeof(p_criteria) <> 'array' OR jsonb_array_length(p_criteria) = 0 THEN
    RAISE EXCEPTION 'Criteria must be a non-empty JSON array';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_criteria)
  LOOP
    v_name := btrim(v_item ->> 'name');
    v_keep_names := array_append(v_keep_names, v_name);
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM public.group_criteria gc
    JOIN public.score_items si ON si.criterion_id = gc.id AND si.group_id = gc.group_id
    WHERE gc.group_id = p_group_id
      AND NOT (gc.name = ANY(v_keep_names))
  ) THEN
    RAISE EXCEPTION '已有評審對欲移除的評分項目送出分數，請先執行「清空評分紀錄」後再刪除該項目。';
  END IF;

  DELETE FROM public.special_awards sa
  WHERE sa.group_id = p_group_id
    AND sa.criterion_id IN (
      SELECT gc.id
      FROM public.group_criteria gc
      WHERE gc.group_id = p_group_id
        AND NOT (gc.name = ANY(v_keep_names))
    );

  DELETE FROM public.group_criteria gc
  WHERE gc.group_id = p_group_id
    AND NOT (gc.name = ANY(v_keep_names));

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_criteria)
  LOOP
    v_name := btrim(v_item ->> 'name');
    v_weight := (v_item ->> 'weight')::numeric(5,2);
    v_description := btrim(coalesce(v_item ->> 'description', ''));
    v_sort := coalesce((v_item ->> 'sort_order')::integer, v_idx);

    SELECT gc.id INTO v_existing_id
      FROM public.group_criteria gc
      WHERE gc.group_id = p_group_id AND gc.name = v_name;

    IF v_existing_id IS NOT NULL THEN
      UPDATE public.group_criteria gc
      SET weight = v_weight, description = v_description, sort_order = v_sort
      WHERE gc.id = v_existing_id;
    ELSE
      INSERT INTO public.group_criteria (group_id, name, weight, description, sort_order)
      VALUES (p_group_id, v_name, v_weight, v_description, v_sort);
    END IF;

    v_idx := v_idx + 1;
  END LOOP;

  RETURN QUERY
    SELECT gc.* FROM public.group_criteria gc
    WHERE gc.group_id = p_group_id
    ORDER BY gc.sort_order, gc.name;
END;
$$;

-- 12.2 匿名評審認領組別席次（將 auth.uid() 綁定至 Judge-01..Judge-N）
CREATE OR REPLACE FUNCTION public.claim_judge_seat(
  p_group_id uuid,
  p_judge_code text
)
RETURNS public.group_judges
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid;
  v_group_status text;
  v_existing_uid_seat public.group_judges%ROWTYPE;
  v_target_seat public.group_judges%ROWTYPE;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Anonymous authentication is required to claim a judge seat';
  END IF;

  SELECT cg.status INTO v_group_status
    FROM public.competition_groups cg
    WHERE cg.id = p_group_id;

  IF v_group_status IS NULL OR v_group_status NOT IN ('active', 'settled') THEN
    RAISE EXCEPTION 'Group (%) is not open for judges (status: %)', p_group_id, v_group_status;
  END IF;

  -- 若此匿名會話已於本組認領席次，直接驗證並回傳
  SELECT gj.* INTO v_existing_uid_seat
    FROM public.group_judges gj
    WHERE gj.group_id = p_group_id
      AND gj.auth_user_id = v_uid;

  IF FOUND THEN
    IF lower(v_existing_uid_seat.judge_code) <> lower(btrim(p_judge_code)) THEN
      RAISE EXCEPTION 'This anonymous session is already bound to judge % in group %', v_existing_uid_seat.judge_code, p_group_id;
    END IF;
    RETURN v_existing_uid_seat;
  END IF;

  -- 鎖定並認領尚未被綁定的評審席次
  SELECT gj.* INTO v_target_seat
    FROM public.group_judges gj
    WHERE gj.group_id = p_group_id
      AND lower(gj.judge_code) = lower(btrim(p_judge_code))
    FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Judge code "%" does not exist in group %', p_judge_code, p_group_id;
  END IF;

  IF v_target_seat.status = 'revoked' THEN
    RAISE EXCEPTION 'Judge code "%" has been revoked', p_judge_code;
  END IF;

  IF v_target_seat.auth_user_id IS NOT NULL AND v_target_seat.auth_user_id <> v_uid THEN
    RAISE EXCEPTION 'Judge code "%" is already claimed by another device session', p_judge_code;
  END IF;

  UPDATE public.group_judges gj
  SET
    auth_user_id = v_uid,
    joined_at = coalesce(gj.joined_at, now()),
    last_active_at = now(),
    status = CASE WHEN gj.status = 'pending' THEN 'active' ELSE gj.status END
  WHERE gj.id = v_target_seat.id
  RETURNING * INTO v_target_seat;

  RETURN v_target_seat;
END;
$$;

-- 12.3 評審送出單筆正式評分並立即鎖定（防重複、防漏項、自動更新評審進度狀態）
CREATE OR REPLACE FUNCTION public.submit_locked_score(
  p_group_id uuid,
  p_participant_id uuid,
  p_scores jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_judge public.group_judges%ROWTYPE;
  v_criteria_count integer;
  v_scored_count integer;
  v_weighted_total numeric(10,4) := 0;
  v_submission_id uuid;
  v_criterion record;
  v_raw_score numeric(5,2);
  v_total_participants integer;
  v_judge_scored_count integer;
BEGIN
  SELECT gj.* INTO v_judge
    FROM public.group_judges gj
    WHERE gj.group_id = p_group_id
      AND gj.auth_user_id = auth.uid()
      AND gj.status IN ('pending', 'active');

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active anonymous judge session not found for group (%)', p_group_id;
  END IF;

  IF jsonb_typeof(p_scores) <> 'object' THEN
    RAISE EXCEPTION 'p_scores must be a JSON object keyed by criterion_id';
  END IF;

  SELECT count(*) INTO v_criteria_count
    FROM public.group_criteria gc
    WHERE gc.group_id = p_group_id;

  SELECT count(*) INTO v_scored_count
    FROM jsonb_object_keys(p_scores);

  IF v_criteria_count = 0 OR v_scored_count <> v_criteria_count THEN
    RAISE EXCEPTION 'Must provide scores for all % group criteria (received %)', v_criteria_count, v_scored_count;
  END IF;

  FOR v_criterion IN
    SELECT gc.id, gc.name, gc.weight
    FROM public.group_criteria gc
    WHERE gc.group_id = p_group_id
  LOOP
    IF NOT (p_scores ? v_criterion.id::text) THEN
      RAISE EXCEPTION 'Missing score for criterion % (%)', v_criterion.name, v_criterion.id;
    END IF;

    v_raw_score := (p_scores ->> v_criterion.id::text)::numeric(5,2);
    IF v_raw_score < 1 OR v_raw_score > 100 THEN
      RAISE EXCEPTION 'Score for % must be between 1 and 100 (got %)', v_criterion.name, v_raw_score;
    END IF;

    v_weighted_total := v_weighted_total + (v_raw_score * (v_criterion.weight / 100.0));
  END LOOP;

  INSERT INTO public.score_submissions (
    group_id,
    participant_id,
    judge_id,
    weighted_total,
    is_locked
  )
  VALUES (
    p_group_id,
    p_participant_id,
    v_judge.id,
    round(v_weighted_total, 2)::numeric(6,2),
    true
  )
  RETURNING id INTO v_submission_id;

  INSERT INTO public.score_items (
    group_id,
    submission_id,
    criterion_id,
    criterion_name,
    weight_snapshot,
    score
  )
  SELECT
    p_group_id,
    v_submission_id,
    gc.id,
    gc.name,
    gc.weight,
    (p_scores ->> gc.id::text)::numeric(5,2)
  FROM public.group_criteria gc
  WHERE gc.group_id = p_group_id;

  -- 更新匿名評審狀態與完成進度
  SELECT count(*)::integer INTO v_total_participants
    FROM public.participants p
    WHERE p.group_id = p_group_id;

  SELECT count(*)::integer INTO v_judge_scored_count
    FROM public.score_submissions ss
    WHERE ss.group_id = p_group_id AND ss.judge_id = v_judge.id;

  UPDATE public.group_judges gj
  SET
    joined_at = coalesce(gj.joined_at, now()),
    last_active_at = now(),
    status = CASE
      WHEN v_total_participants > 0 AND v_judge_scored_count >= v_total_participants THEN 'completed'
      ELSE 'active'
    END,
    completed_at = CASE
      WHEN v_total_participants > 0 AND v_judge_scored_count >= v_total_participants THEN now()
      ELSE NULL
    END
  WHERE gj.id = v_judge.id;

  RETURN v_submission_id;
END;
$$;

-- 12.4 管理員縮減評審席次（可選擇性一併清除該評審於此組別的既有評分明細）
CREATE OR REPLACE FUNCTION public.remove_group_judges(
  p_group_id uuid,
  p_judge_ids uuid[]
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_group_status text;
BEGIN
  IF NOT (auth.role() = 'anon' OR public.is_competition_admin()) THEN
    RAISE EXCEPTION 'Only competition admins can remove judge seats';
  END IF;

  SELECT cg.status INTO v_group_status
    FROM public.competition_groups cg
    WHERE cg.id = p_group_id;

  IF v_group_status IS NULL THEN
    RAISE EXCEPTION 'Competition group (%) not found', p_group_id;
  END IF;

  IF v_group_status = 'settled' THEN
    RAISE EXCEPTION 'Cannot remove judge seats from settled group (%)', p_group_id;
  END IF;

  IF p_judge_ids IS NULL OR array_length(p_judge_ids, 1) IS NULL THEN
    RETURN;
  END IF;

  PERFORM set_config('gradingsys.allow_judge_seat_cleanup', 'on', true);

  DELETE FROM public.score_items si
  WHERE si.group_id = p_group_id
    AND si.submission_id IN (
      SELECT ss.id
      FROM public.score_submissions ss
      WHERE ss.group_id = p_group_id
        AND ss.judge_id = ANY(p_judge_ids)
    );

  DELETE FROM public.score_submissions ss
  WHERE ss.group_id = p_group_id
    AND ss.judge_id = ANY(p_judge_ids);

  DELETE FROM public.group_judges gj
  WHERE gj.group_id = p_group_id
    AND gj.id = ANY(p_judge_ids);
END;
$$;

-- 12.5 管理員刪除整個比賽組別（依外鍵順序清除所有子資料後刪除組別本身）
CREATE OR REPLACE FUNCTION public.admin_delete_group(
  p_group_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF NOT (auth.role() = 'anon' OR public.is_competition_admin()) THEN
    RAISE EXCEPTION 'Only competition admins can delete competition groups';
  END IF;

  PERFORM set_config('gradingsys.allow_admin_maintenance', 'on', true);

  DELETE FROM public.settlement_results WHERE group_id = p_group_id;
  DELETE FROM public.score_items WHERE group_id = p_group_id;
  DELETE FROM public.score_submissions WHERE group_id = p_group_id;
  DELETE FROM public.special_awards WHERE group_id = p_group_id;
  DELETE FROM public.group_judges WHERE group_id = p_group_id;
  DELETE FROM public.participants WHERE group_id = p_group_id;
  DELETE FROM public.group_criteria WHERE group_id = p_group_id;
  DELETE FROM public.competition_groups WHERE id = p_group_id;
END;
$$;

-- 12.6 管理員清空組別測試評分（保留名單與標準，重設評審進度、行政加減分與超時，狀態重設為進行中）
CREATE OR REPLACE FUNCTION public.admin_reset_group_scores(
  p_group_id uuid
)
RETURNS public.competition_groups
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_group public.competition_groups%ROWTYPE;
BEGIN
  IF NOT (auth.role() = 'anon' OR public.is_competition_admin()) THEN
    RAISE EXCEPTION 'Only competition admins can reset group scores';
  END IF;

  PERFORM set_config('gradingsys.allow_admin_maintenance', 'on', true);

  DELETE FROM public.settlement_results WHERE group_id = p_group_id;
  DELETE FROM public.score_items WHERE group_id = p_group_id;
  DELETE FROM public.score_submissions WHERE group_id = p_group_id;

  UPDATE public.group_judges gj
  SET
    status = 'pending',
    joined_at = NULL,
    last_active_at = NULL,
    completed_at = NULL
  WHERE gj.group_id = p_group_id
    AND gj.status <> 'revoked';

  UPDATE public.participants p
  SET
    admin_bonuses = '[]'::jsonb,
    is_overtime = false
  WHERE p.group_id = p_group_id;

  UPDATE public.competition_groups cg
  SET
    status = 'active',
    settled_at = NULL,
    updated_at = now()
  WHERE cg.id = p_group_id
  RETURNING * INTO v_group;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Competition group (%) not found', p_group_id;
  END IF;

  RETURN v_group;
END;
$$;

-- 12.7 管理員修改組別名稱
CREATE OR REPLACE FUNCTION public.admin_rename_group(
  p_group_id uuid,
  p_group_name text
)
RETURNS public.competition_groups
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_trimmed text := btrim(coalesce(p_group_name, ''));
  v_group public.competition_groups%ROWTYPE;
BEGIN
  IF NOT (auth.role() = 'anon' OR public.is_competition_admin()) THEN
    RAISE EXCEPTION 'Only competition admins can rename competition groups';
  END IF;

  IF char_length(v_trimmed) = 0 THEN
    RAISE EXCEPTION 'Group name cannot be empty';
  END IF;

  PERFORM set_config('gradingsys.allow_admin_maintenance', 'on', true);

  UPDATE public.competition_groups cg
  SET
    group_name = v_trimmed,
    updated_at = now()
  WHERE cg.id = p_group_id
  RETURNING * INTO v_group;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Competition group (%) not found', p_group_id;
  END IF;

  RETURN v_group;
END;
$$;

-- 12.11 管理員批次更新組別出場順序（支援包含已結算組別在內的排序調整）
CREATE OR REPLACE FUNCTION public.admin_reorder_groups(
  p_group_ids uuid[]
)
RETURNS SETOF public.competition_groups
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_idx integer;
  v_gid uuid;
BEGIN
  IF NOT (auth.role() = 'anon' OR public.is_competition_admin()) THEN
    RAISE EXCEPTION 'Only competition admins can reorder competition groups';
  END IF;

  IF p_group_ids IS NULL OR array_length(p_group_ids, 1) IS NULL THEN
    RETURN;
  END IF;

  PERFORM set_config('gradingsys.allow_admin_maintenance', 'on', true);

  FOR v_idx IN 1..array_length(p_group_ids, 1)
  LOOP
    v_gid := p_group_ids[v_idx];
    UPDATE public.competition_groups cg
    SET
      sort_order = v_idx,
      updated_at = now()
    WHERE cg.id = v_gid;
  END LOOP;

  RETURN QUERY
    SELECT cg.* FROM public.competition_groups cg
    ORDER BY cg.sort_order ASC, cg.created_at ASC;
END;
$$;

-- 12.12 管理員設定全場統一評審人數（同步更新 competition_settings、所有組別 judge_count 與 group_judges）
CREATE OR REPLACE FUNCTION public.admin_dispatch_global_judges(
  p_judge_count integer,
  p_confirm_delete_scored boolean DEFAULT false
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_desired_codes text[] := ARRAY[]::text[];
  v_idx integer;
  v_code text;
  v_affected_summary text;
  v_excess_judge_ids uuid[];
BEGIN
  IF NOT (auth.role() = 'anon' OR public.is_competition_admin()) THEN
    RAISE EXCEPTION 'Only competition admins can configure global judge count';
  END IF;

  IF p_judge_count IS NULL OR p_judge_count < 1 OR p_judge_count > 50 THEN
    RAISE EXCEPTION 'Judge count N must be between 1 and 50';
  END IF;

  FOR v_idx IN 1..p_judge_count
  LOOP
    v_code := 'Judge-' || lpad(v_idx::text, 2, '0');
    v_desired_codes := array_append(v_desired_codes, v_code);
  END LOOP;

  SELECT string_agg(DISTINCT cg.group_name || ' (' || gj.judge_code || ')', '、')
    INTO v_affected_summary
    FROM public.group_judges gj
    JOIN public.competition_groups cg ON cg.id = gj.group_id
    WHERE NOT (gj.judge_code = ANY(v_desired_codes))
      AND EXISTS (
        SELECT 1 FROM public.score_submissions ss
        WHERE ss.group_id = gj.group_id AND ss.judge_id = gj.id
      );

  IF v_affected_summary IS NOT NULL AND NOT coalesce(p_confirm_delete_scored, false) THEN
    RAISE EXCEPTION '欲移除的評審席次在以下組別已有評分紀錄：%，需確認後方可移除。', v_affected_summary;
  END IF;

  PERFORM set_config('gradingsys.allow_admin_maintenance', 'on', true);

  INSERT INTO public.competition_settings (id, judge_count, updated_at)
  VALUES (1, p_judge_count, now())
  ON CONFLICT (id) DO UPDATE
  SET judge_count = EXCLUDED.judge_count,
      updated_at = now();

  UPDATE public.competition_groups cg
  SET judge_count = p_judge_count,
      updated_at = now()
  WHERE cg.id IS NOT NULL;

  -- 為所有現有組別補齊 Judge-01..Judge-N
  FOR v_idx IN 1..p_judge_count
  LOOP
    v_code := 'Judge-' || lpad(v_idx::text, 2, '0');
    INSERT INTO public.group_judges (group_id, judge_code, display_label, status)
    SELECT cg.id, v_code, '評審 ' || lpad(v_idx::text, 2, '0'), 'pending'
    FROM public.competition_groups cg
    ON CONFLICT (group_id, judge_code) DO UPDATE
    SET status = CASE
      WHEN public.group_judges.status = 'revoked' THEN 'pending'
      ELSE public.group_judges.status
    END;
  END LOOP;

  -- 移除所有組別中超出 Judge-N 的多餘席次及關聯評分
  SELECT array_agg(gj.id)
    INTO v_excess_judge_ids
    FROM public.group_judges gj
    WHERE NOT (gj.judge_code = ANY(v_desired_codes));

  IF v_excess_judge_ids IS NOT NULL AND array_length(v_excess_judge_ids, 1) > 0 THEN
    DELETE FROM public.score_items si
    WHERE si.submission_id IN (
      SELECT ss.id FROM public.score_submissions ss
      WHERE ss.judge_id = ANY(v_excess_judge_ids)
    );

    DELETE FROM public.score_submissions ss
    WHERE ss.judge_id = ANY(v_excess_judge_ids);

    DELETE FROM public.group_judges gj
    WHERE gj.id = ANY(v_excess_judge_ids);
  END IF;

  RETURN p_judge_count;
END;
$$;

-- 12.8 管理員解除已結算組別鎖定（恢復為進行中以便修正後重新結算）
CREATE OR REPLACE FUNCTION public.admin_unlock_group_settlement(
  p_group_id uuid
)
RETURNS public.competition_groups
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_group public.competition_groups%ROWTYPE;
BEGIN
  IF NOT (auth.role() = 'anon' OR public.is_competition_admin()) THEN
    RAISE EXCEPTION 'Only competition admins can unlock settled groups';
  END IF;

  PERFORM set_config('gradingsys.allow_admin_maintenance', 'on', true);

  DELETE FROM public.settlement_results WHERE group_id = p_group_id;

  UPDATE public.competition_groups cg
  SET
    status = 'active',
    settled_at = NULL,
    updated_at = now()
  WHERE cg.id = p_group_id
  RETURNING * INTO v_group;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Competition group (%) not found', p_group_id;
  END IF;

  RETURN v_group;
END;
$$;

-- 12.9 管理員刪除單一參賽隊伍及其關聯評分紀錄
CREATE OR REPLACE FUNCTION public.admin_delete_participant(
  p_group_id uuid,
  p_participant_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_group_status text;
  v_total_participants integer;
BEGIN
  IF NOT (auth.role() = 'anon' OR public.is_competition_admin()) THEN
    RAISE EXCEPTION 'Only competition admins can delete participants';
  END IF;

  SELECT cg.status INTO v_group_status
    FROM public.competition_groups cg
    WHERE cg.id = p_group_id;

  IF v_group_status IS NULL THEN
    RAISE EXCEPTION 'Competition group (%) not found', p_group_id;
  END IF;

  IF v_group_status = 'settled' THEN
    RAISE EXCEPTION 'Group (%) is settled. Please unlock settlement before deleting participants', p_group_id;
  END IF;

  PERFORM set_config('gradingsys.allow_admin_maintenance', 'on', true);

  DELETE FROM public.settlement_results
  WHERE group_id = p_group_id AND participant_id = p_participant_id;

  DELETE FROM public.score_items si
  WHERE si.group_id = p_group_id
    AND si.submission_id IN (
      SELECT ss.id
      FROM public.score_submissions ss
      WHERE ss.group_id = p_group_id
        AND ss.participant_id = p_participant_id
    );

  DELETE FROM public.score_submissions
  WHERE group_id = p_group_id AND participant_id = p_participant_id;

  DELETE FROM public.participants
  WHERE group_id = p_group_id AND id = p_participant_id;

  SELECT count(*)::integer INTO v_total_participants
    FROM public.participants p
    WHERE p.group_id = p_group_id;

  UPDATE public.group_judges gj
  SET
    status = CASE
      WHEN v_total_participants > 0 AND (
        SELECT count(*) FROM public.score_submissions ss
        WHERE ss.group_id = p_group_id AND ss.judge_id = gj.id
      ) >= v_total_participants THEN 'completed'
      WHEN (
        SELECT count(*) FROM public.score_submissions ss
        WHERE ss.group_id = p_group_id AND ss.judge_id = gj.id
      ) > 0 THEN 'active'
      WHEN gj.joined_at IS NOT NULL THEN 'active'
      ELSE 'pending'
    END,
    completed_at = CASE
      WHEN v_total_participants > 0 AND (
        SELECT count(*) FROM public.score_submissions ss
        WHERE ss.group_id = p_group_id AND ss.judge_id = gj.id
      ) >= v_total_participants THEN coalesce(gj.completed_at, now())
      ELSE NULL
    END
  WHERE gj.group_id = p_group_id
    AND gj.status <> 'revoked';
END;
$$;

-- 12.10 管理員重設／退回單一評審評分進度
CREATE OR REPLACE FUNCTION public.admin_reset_judge_progress(
  p_group_id uuid,
  p_judge_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_group_status text;
BEGIN
  IF NOT (auth.role() = 'anon' OR public.is_competition_admin()) THEN
    RAISE EXCEPTION 'Only competition admins can reset judge progress';
  END IF;

  SELECT cg.status INTO v_group_status
    FROM public.competition_groups cg
    WHERE cg.id = p_group_id;

  IF v_group_status IS NULL THEN
    RAISE EXCEPTION 'Competition group (%) not found', p_group_id;
  END IF;

  IF v_group_status = 'settled' THEN
    RAISE EXCEPTION 'Group (%) is settled. Please unlock settlement before resetting judge progress', p_group_id;
  END IF;

  PERFORM set_config('gradingsys.allow_admin_maintenance', 'on', true);

  DELETE FROM public.score_items si
  WHERE si.group_id = p_group_id
    AND si.submission_id IN (
      SELECT ss.id
      FROM public.score_submissions ss
      WHERE ss.group_id = p_group_id
        AND ss.judge_id = p_judge_id
    );

  DELETE FROM public.score_submissions
  WHERE group_id = p_group_id AND judge_id = p_judge_id;

  UPDATE public.group_judges gj
  SET
    status = 'pending',
    joined_at = NULL,
    last_active_at = NULL,
    completed_at = NULL
  WHERE gj.group_id = p_group_id
    AND gj.id = p_judge_id
    AND gj.status <> 'revoked';
END;
$$;

-- ----------------------------------------------------------------------------
-- 13. Row-Level Security (RLS) 權限隔離政策（全面加上明確表別名與前綴）
-- ----------------------------------------------------------------------------

ALTER TABLE public.competition_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_criteria ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.special_awards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_judges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.score_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.score_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settlement_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competition_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage competition_settings" ON public.competition_settings;
CREATE POLICY "Admins manage competition_settings"
  ON public.competition_settings FOR ALL
  TO anon, authenticated
  USING (auth.role() = 'anon' OR public.is_competition_admin())
  WITH CHECK (auth.role() = 'anon' OR public.is_competition_admin());

-- app_settings：管理員（anon 或 admin）完全讀寫；匿名評審可讀取 Google Sheets Webhook 設定
DROP POLICY IF EXISTS "Admins manage app_settings" ON public.app_settings;
CREATE POLICY "Admins manage app_settings"
  ON public.app_settings FOR ALL
  TO anon, authenticated
  USING (auth.role() = 'anon' OR public.is_competition_admin())
  WITH CHECK (auth.role() = 'anon' OR public.is_competition_admin());

DROP POLICY IF EXISTS "Judges read webhook app_settings" ON public.app_settings;
CREATE POLICY "Judges read webhook app_settings"
  ON public.app_settings FOR SELECT
  TO authenticated
  USING (public.app_settings.key = 'google_sheets_webhook_url');

-- admin_users：僅管理員可檢視
DROP POLICY IF EXISTS "Admins can view admin_users" ON public.admin_users;
CREATE POLICY "Admins can view admin_users"
  ON public.admin_users FOR SELECT
  TO authenticated
  USING (public.is_competition_admin());

-- competition_groups：管理員（anon 或 admin）可管理所有組別；評審僅能檢視 active 與 settled 組別
DROP POLICY IF EXISTS "Admins full select/insert/update on competition_groups" ON public.competition_groups;
CREATE POLICY "Admins full select/insert/update on competition_groups"
  ON public.competition_groups FOR ALL
  TO anon, authenticated
  USING (auth.role() = 'anon' OR public.is_competition_admin())
  WITH CHECK (auth.role() = 'anon' OR public.is_competition_admin());

DROP POLICY IF EXISTS "Judges can read active or settled groups" ON public.competition_groups;
CREATE POLICY "Judges can read active or settled groups"
  ON public.competition_groups FOR SELECT
  TO authenticated
  USING (public.competition_groups.status IN ('active', 'settled'));

-- group_criteria：管理員完全存取；評審僅能讀取 active/settled 組別標準
DROP POLICY IF EXISTS "Admins manage group_criteria" ON public.group_criteria;
CREATE POLICY "Admins manage group_criteria"
  ON public.group_criteria FOR ALL
  TO anon, authenticated
  USING (auth.role() = 'anon' OR public.is_competition_admin())
  WITH CHECK (auth.role() = 'anon' OR public.is_competition_admin());

DROP POLICY IF EXISTS "Judges read active/settled group_criteria" ON public.group_criteria;
CREATE POLICY "Judges read active/settled group_criteria"
  ON public.group_criteria FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.competition_groups g
      WHERE g.id = public.group_criteria.group_id
        AND g.status IN ('active', 'settled')
    )
  );

-- special_awards：管理員完全存取；評審僅可讀取 active/settled 組別設定
DROP POLICY IF EXISTS "Admins manage special_awards" ON public.special_awards;
CREATE POLICY "Admins manage special_awards"
  ON public.special_awards FOR ALL
  TO anon, authenticated
  USING (auth.role() = 'anon' OR public.is_competition_admin())
  WITH CHECK (auth.role() = 'anon' OR public.is_competition_admin());

DROP POLICY IF EXISTS "Judges read active/settled special_awards" ON public.special_awards;
CREATE POLICY "Judges read active/settled special_awards"
  ON public.special_awards FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.competition_groups g
      WHERE g.id = public.special_awards.group_id
        AND g.status IN ('active', 'settled')
    )
  );

-- participants：管理員完全存取；評審可讀取 active/settled 組別名單
DROP POLICY IF EXISTS "Admins manage participants" ON public.participants;
CREATE POLICY "Admins manage participants"
  ON public.participants FOR ALL
  TO anon, authenticated
  USING (auth.role() = 'anon' OR public.is_competition_admin())
  WITH CHECK (auth.role() = 'anon' OR public.is_competition_admin());

DROP POLICY IF EXISTS "Judges read active/settled participants" ON public.participants;
CREATE POLICY "Judges read active/settled participants"
  ON public.participants FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.competition_groups g
      WHERE g.id = public.participants.group_id
        AND g.status IN ('active', 'settled')
    )
  );

-- group_judges：管理員完全管理；匿名評審僅能檢視與更新自己的連線活動狀態
DROP POLICY IF EXISTS "Admins manage group_judges" ON public.group_judges;
CREATE POLICY "Admins manage group_judges"
  ON public.group_judges FOR ALL
  TO anon, authenticated
  USING (auth.role() = 'anon' OR public.is_competition_admin())
  WITH CHECK (auth.role() = 'anon' OR public.is_competition_admin());

DROP POLICY IF EXISTS "Judges read own judge record" ON public.group_judges;
CREATE POLICY "Judges read own judge record"
  ON public.group_judges FOR SELECT
  TO authenticated
  USING (public.group_judges.auth_user_id = auth.uid());

DROP POLICY IF EXISTS "Judges update own active status" ON public.group_judges;
CREATE POLICY "Judges update own active status"
  ON public.group_judges FOR UPDATE
  TO authenticated
  USING (public.group_judges.auth_user_id = auth.uid() AND public.group_judges.status <> 'revoked')
  WITH CHECK (public.group_judges.auth_user_id = auth.uid() AND public.group_judges.status IN ('pending', 'active', 'completed'));

-- score_submissions：管理員（anon 或 admin）僅可讀取；匿名評審僅可讀取自己的鎖定紀錄並新增一次
-- 嚴格不建立 UPDATE / DELETE Policy
DROP POLICY IF EXISTS "Admins read all score_submissions" ON public.score_submissions;
CREATE POLICY "Admins read all score_submissions"
  ON public.score_submissions FOR SELECT
  TO anon, authenticated
  USING (auth.role() = 'anon' OR public.is_competition_admin());

DROP POLICY IF EXISTS "Judges read own score_submissions" ON public.score_submissions;
CREATE POLICY "Judges read own score_submissions"
  ON public.score_submissions FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.group_judges gj
      WHERE gj.id = public.score_submissions.judge_id
        AND gj.auth_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Judges insert own score_submission once for active group" ON public.score_submissions;
CREATE POLICY "Judges insert own score_submission once for active group"
  ON public.score_submissions FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.group_judges gj
      JOIN public.competition_groups g ON g.id = gj.group_id
      WHERE gj.id = public.score_submissions.judge_id
        AND gj.group_id = public.score_submissions.group_id
        AND (auth.role() = 'anon' OR gj.auth_user_id = auth.uid())
        AND gj.status IN ('pending', 'active')
        AND g.status = 'active'
    )
  );

-- score_items：管理員可讀；評審僅可讀寫屬於自己 submission 的明細
DROP POLICY IF EXISTS "Admins read all score_items" ON public.score_items;
CREATE POLICY "Admins read all score_items"
  ON public.score_items FOR SELECT
  TO anon, authenticated
  USING (auth.role() = 'anon' OR public.is_competition_admin());

DROP POLICY IF EXISTS "Judges read own score_items" ON public.score_items;
CREATE POLICY "Judges read own score_items"
  ON public.score_items FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.score_submissions ss
      JOIN public.group_judges gj ON gj.id = ss.judge_id
      WHERE ss.id = public.score_items.submission_id
        AND gj.auth_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Judges insert own score_items" ON public.score_items;
CREATE POLICY "Judges insert own score_items"
  ON public.score_items FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.score_submissions ss
      JOIN public.group_judges gj ON gj.id = ss.judge_id
      WHERE ss.id = public.score_items.submission_id
        AND ss.group_id = public.score_items.group_id
        AND (auth.role() = 'anon' OR gj.auth_user_id = auth.uid())
    )
  );

-- settlement_results：管理員可寫入結算快照與讀取；評審可讀取已結算榜單
DROP POLICY IF EXISTS "Admins insert and read settlement_results" ON public.settlement_results;
CREATE POLICY "Admins insert and read settlement_results"
  ON public.settlement_results FOR SELECT
  TO anon, authenticated
  USING (auth.role() = 'anon' OR public.is_competition_admin());

DROP POLICY IF EXISTS "Admins insert settlement_results" ON public.settlement_results;
CREATE POLICY "Admins insert settlement_results"
  ON public.settlement_results FOR INSERT
  TO anon, authenticated
  WITH CHECK (auth.role() = 'anon' OR public.is_competition_admin());

DROP POLICY IF EXISTS "Judges read settlement_results of settled groups" ON public.settlement_results;
CREATE POLICY "Judges read settlement_results of settled groups"
  ON public.settlement_results FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.competition_groups g
      WHERE g.id = public.settlement_results.group_id
        AND g.status = 'settled'
    )
  );

-- ----------------------------------------------------------------------------
-- 14. 啟用 Supabase Realtime 即時訂閱（具備 Idempotent 檢查）
-- 註：judge_group_progress 為 View，PostgreSQL Publication 僅支援基礎資料表；
--     其底層資料表 group_judges、participants、score_submissions 均已加入。
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_table text;
  v_tables text[] := ARRAY[
    'competition_groups',
    'group_criteria',
    'special_awards',
    'participants',
    'group_judges',
    'score_submissions',
    'score_items',
    'settlement_results',
    'app_settings',
    'competition_settings'
  ];
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH v_table IN ARRAY v_tables
    LOOP
      IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables pt
        WHERE pt.pubname = 'supabase_realtime'
          AND pt.schemaname = 'public'
          AND pt.tablename = v_table
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
      END IF;
    END LOOP;
  END IF;
END
$$;

-- ----------------------------------------------------------------------------
-- 15. 明確授與 PostgREST 角色（anon / authenticated / service_role）資料表、序列與函式權限
--     確保未登入 Supabase Auth 的管理端（anon key）與匿名評審皆不發生 permission denied
--     註：RLS 政策與防竄改 Triggers 仍維持全面生效
-- ----------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON ALL ROUTINES IN SCHEMA public TO anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL PRIVILEGES ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL PRIVILEGES ON SEQUENCES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL PRIVILEGES ON ROUTINES TO anon, authenticated, service_role;
