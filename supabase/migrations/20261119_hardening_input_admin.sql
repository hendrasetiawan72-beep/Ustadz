-- ==============================================================================
-- MIGRATION: HARDENING INPUT DATA ADMIN
-- Sistem Absensi Piket Ustadz & Santri — Ponpes Baitul Arqom SMK Muhiba
-- Tanggal : 2026-11-19
-- Dasar   : supabase_schema.sql (versi awal) vs. kode aplikasi src/lib/db.ts
--
-- Jalankan di Supabase > SQL Editor (satu kali, aman dijalankan ulang / idempotent).
--
-- MASALAH YANG DIPERBAIKI
--  [1] piket_schedule.created_by, activity_sessions.created_by,
--      student_attendance.recorded_by, audit_logs.actor_id = NOT NULL, padahal
--      aplikasi TIDAK mengirim nilainya  -> simpan jadwal / sesi / absensi gagal,
--      audit log gagal diam-diam.
--  [2] Kolom yang dipakai aplikasi tetapi tidak ada di tabel:
--      piket_schedule.session_type, activity_sessions.activity_id,
--      app_settings.document_city / document_date_mode / manual_document_date /
--      recurring_template  -> simpan jadwal, simpan pengaturan, dan baca jadwal gagal.
--  [3] Impor Excel (upsert onConflict) menimpa PRIMARY KEY (id) baris lama ->
--      gagal FK bila ustadz/santri sudah punya jadwal/absensi.
--  [4] activity_sessions.ustadz_id ON DELETE RESTRICT -> admin tidak bisa menghapus
--      ustadz yang pernah mengisi sesi.
--  [5] profiles hanya punya policy SELECT -> admin tidak bisa tambah/ubah/hapus profil.
--  [6] RLS lama "USING (true)" untuk semua role termasuk anon -> siapa pun dengan
--      anon key dapat membaca/menulis/menghapus data (termasuk data wali santri).
--  [7] Data kotor: spasi di NBM/NIS (menyebabkan duplikat semu), substitute_ustadz_id
--      berisi string kosong (melanggar FK), week_start/day_name dihitung klien.
--  [8] Tidak ada updated_at otomatis; default id memakai uuid-ossp (rawan di Supabase
--      baru karena extension ada di schema "extensions").
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 0. PRASYARAT
-- ------------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pgcrypto;  -- gen_random_uuid() (sudah bawaan PG13+, aman)

-- ------------------------------------------------------------------------------
-- 1. KOLOM YANG HILANG  [2]
-- ------------------------------------------------------------------------------
ALTER TABLE public.app_settings
    ADD COLUMN IF NOT EXISTS document_city        TEXT DEFAULT 'Bawang',
    ADD COLUMN IF NOT EXISTS document_date_mode   TEXT DEFAULT 'auto',
    ADD COLUMN IF NOT EXISTS manual_document_date TEXT,
    ADD COLUMN IF NOT EXISTS recurring_template   JSONB;   -- NULL => aplikasi pakai template bawaan

-- Rapikan data lama sebelum constraint dipasang
UPDATE public.app_settings
   SET document_date_mode = 'auto'
 WHERE document_date_mode IS NULL OR document_date_mode NOT IN ('auto', 'manual');

ALTER TABLE public.app_settings DROP CONSTRAINT IF EXISTS app_settings_document_date_mode_chk;
ALTER TABLE public.app_settings
    ADD CONSTRAINT app_settings_document_date_mode_chk
    CHECK (document_date_mode IN ('auto', 'manual'));

ALTER TABLE public.app_settings DROP CONSTRAINT IF EXISTS app_settings_week_starts_on_chk;
ALTER TABLE public.app_settings
    ADD CONSTRAINT app_settings_week_starts_on_chk
    CHECK (week_starts_on IS NULL OR week_starts_on BETWEEN 0 AND 6);

ALTER TABLE public.piket_schedule
    ADD COLUMN IF NOT EXISTS session_type TEXT NOT NULL DEFAULT 'both';

ALTER TABLE public.piket_schedule DROP CONSTRAINT IF EXISTS piket_schedule_session_type_chk;
ALTER TABLE public.piket_schedule
    ADD CONSTRAINT piket_schedule_session_type_chk
    CHECK (session_type IN ('night', 'morning', 'both'));

ALTER TABLE public.activity_sessions
    ADD COLUMN IF NOT EXISTS activity_id TEXT;

-- updated_at untuk tabel yang belum punya
ALTER TABLE public.piket_realization
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.activity_sessions
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- ------------------------------------------------------------------------------
-- 2. DEFAULT ID TANPA uuid-ossp  [8]
-- ------------------------------------------------------------------------------
ALTER TABLE public.ustadz              ALTER COLUMN id SET DEFAULT ('ust-'  || replace(gen_random_uuid()::text, '-', ''));
ALTER TABLE public.santri              ALTER COLUMN id SET DEFAULT ('san-'  || replace(gen_random_uuid()::text, '-', ''));
ALTER TABLE public.piket_schedule      ALTER COLUMN id SET DEFAULT ('sch-'  || replace(gen_random_uuid()::text, '-', ''));
ALTER TABLE public.piket_realization   ALTER COLUMN id SET DEFAULT ('rea-'  || replace(gen_random_uuid()::text, '-', ''));
ALTER TABLE public.activity_sessions   ALTER COLUMN id SET DEFAULT ('sess-' || replace(gen_random_uuid()::text, '-', ''));
ALTER TABLE public.student_attendance  ALTER COLUMN id SET DEFAULT ('att-'  || replace(gen_random_uuid()::text, '-', ''));
ALTER TABLE public.audit_logs          ALTER COLUMN id SET DEFAULT ('log-'  || replace(gen_random_uuid()::text, '-', ''));

-- ------------------------------------------------------------------------------
-- 3. FOREIGN KEY YANG MENGHALANGI PENGHAPUSAN OLEH ADMIN  [4]
--    Nama ustadz sudah disalin di activity_sessions.ustadz_name, sehingga riwayat
--    sesi tetap utuh walau data ustadz dihapus.
-- ------------------------------------------------------------------------------
DO $$
DECLARE r RECORD;
BEGIN
    FOR r IN
        SELECT c.conname
          FROM pg_constraint c
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
         WHERE c.conrelid = 'public.activity_sessions'::regclass
           AND c.contype = 'f'
           AND a.attname = 'ustadz_id'
    LOOP
        EXECUTE format('ALTER TABLE public.activity_sessions DROP CONSTRAINT %I', r.conname);
    END LOOP;
END $$;

ALTER TABLE public.activity_sessions ALTER COLUMN ustadz_id DROP NOT NULL;
ALTER TABLE public.activity_sessions
    ADD CONSTRAINT activity_sessions_ustadz_id_fkey
    FOREIGN KEY (ustadz_id) REFERENCES public.ustadz(id) ON DELETE SET NULL ON UPDATE CASCADE;

-- ON UPDATE CASCADE pada FK lain (jaring pengaman bila id pernah berubah)
DO $$
DECLARE r RECORD;
BEGIN
    FOR r IN
        SELECT c.conname, c.conrelid::regclass AS tbl, pg_get_constraintdef(c.oid) AS def
          FROM pg_constraint c
         WHERE c.contype = 'f'
           AND c.conrelid IN ('public.piket_schedule'::regclass,
                              'public.piket_realization'::regclass,
                              'public.student_attendance'::regclass)
           AND pg_get_constraintdef(c.oid) NOT ILIKE '%ON UPDATE CASCADE%'
    LOOP
        EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.tbl, r.conname);
        EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I %s ON UPDATE CASCADE',
                       r.tbl, r.conname, r.def);
    END LOOP;
END $$;

-- ------------------------------------------------------------------------------
-- 4. INDEX PENDUKUNG
-- ------------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_piket_week_start   ON public.piket_schedule(week_start);
CREATE INDEX IF NOT EXISTS idx_activity_ustadz    ON public.activity_sessions(ustadz_id);
CREATE INDEX IF NOT EXISTS idx_realization_sched  ON public.piket_realization(schedule_id);
CREATE INDEX IF NOT EXISTS idx_santri_active      ON public.santri(is_active);
CREATE INDEX IF NOT EXISTS idx_audit_created      ON public.audit_logs(created_at DESC);

-- ------------------------------------------------------------------------------
-- 5. FUNGSI BANTU ROLE (dipakai RLS)  [6]
--    SECURITY DEFINER agar tidak rekursif terhadap RLS tabel profiles.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.app_role()
RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
    SELECT p.role FROM public.profiles p WHERE p.id = auth.uid() AND p.is_active = true
$$;

CREATE OR REPLACE FUNCTION public.is_app_admin()
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
    SELECT COALESCE(public.app_role() = 'admin', false)
$$;

REVOKE ALL ON FUNCTION public.app_role()     FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_app_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_role()     TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_app_admin() TO authenticated;

-- ------------------------------------------------------------------------------
-- 6. TRIGGER: ISI OTOMATIS PENCATAT (created_by / recorded_by / actor_id)  [1]
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.trg_fill_actor()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid  TEXT := auth.uid()::text;
    v_name TEXT;
BEGIN
    SELECT p.full_name INTO v_name FROM public.profiles p WHERE p.id = auth.uid();

    IF TG_TABLE_NAME = 'audit_logs' THEN
        -- actor_id TIDAK boleh dipalsukan klien bila ada sesi login
        NEW.actor_id := COALESCE(v_uid, NULLIF(btrim(NEW.actor_id), ''), 'system');
        NEW.actor_name := COALESCE(NULLIF(btrim(NEW.actor_name), ''), v_name, 'Sistem');
    ELSIF TG_TABLE_NAME IN ('piket_schedule', 'activity_sessions') THEN
        NEW.created_by := COALESCE(NULLIF(btrim(NEW.created_by), ''), v_name, v_uid, 'system');
    ELSIF TG_TABLE_NAME IN ('student_attendance', 'piket_realization') THEN
        NEW.recorded_by := COALESCE(NULLIF(btrim(NEW.recorded_by), ''), v_name, v_uid, 'system');
    END IF;
    RETURN NEW;
END $$;

-- Longgarkan NOT NULL agar INSERT tidak ditolak sebelum trigger sempat berjalan
-- (trigger BEFORE INSERT selalu mengisi nilainya, jadi data tetap tidak pernah NULL).
ALTER TABLE public.piket_schedule     ALTER COLUMN created_by  DROP NOT NULL;
ALTER TABLE public.activity_sessions  ALTER COLUMN created_by  DROP NOT NULL;
ALTER TABLE public.student_attendance ALTER COLUMN recorded_by DROP NOT NULL;
ALTER TABLE public.piket_realization  ALTER COLUMN recorded_by DROP NOT NULL;
ALTER TABLE public.audit_logs         ALTER COLUMN actor_id    DROP NOT NULL;

DROP TRIGGER IF EXISTS fill_actor ON public.piket_schedule;
CREATE TRIGGER fill_actor BEFORE INSERT ON public.piket_schedule
    FOR EACH ROW EXECUTE FUNCTION public.trg_fill_actor();
DROP TRIGGER IF EXISTS fill_actor ON public.activity_sessions;
CREATE TRIGGER fill_actor BEFORE INSERT ON public.activity_sessions
    FOR EACH ROW EXECUTE FUNCTION public.trg_fill_actor();
DROP TRIGGER IF EXISTS fill_actor ON public.student_attendance;
CREATE TRIGGER fill_actor BEFORE INSERT ON public.student_attendance
    FOR EACH ROW EXECUTE FUNCTION public.trg_fill_actor();
DROP TRIGGER IF EXISTS fill_actor ON public.piket_realization;
CREATE TRIGGER fill_actor BEFORE INSERT ON public.piket_realization
    FOR EACH ROW EXECUTE FUNCTION public.trg_fill_actor();
DROP TRIGGER IF EXISTS fill_actor ON public.audit_logs;
CREATE TRIGGER fill_actor BEFORE INSERT ON public.audit_logs
    FOR EACH ROW EXECUTE FUNCTION public.trg_fill_actor();

-- Backfill baris lama yang mungkin NULL / kosong
UPDATE public.piket_schedule     SET created_by  = 'system' WHERE created_by  IS NULL OR btrim(created_by)  = '';
UPDATE public.activity_sessions  SET created_by  = 'system' WHERE created_by  IS NULL OR btrim(created_by)  = '';
UPDATE public.student_attendance SET recorded_by = 'system' WHERE recorded_by IS NULL OR btrim(recorded_by) = '';
UPDATE public.piket_realization  SET recorded_by = 'system' WHERE recorded_by IS NULL OR btrim(recorded_by) = '';
UPDATE public.audit_logs         SET actor_id    = 'system' WHERE actor_id    IS NULL OR btrim(actor_id)    = '';

-- ------------------------------------------------------------------------------
-- 7. TRIGGER: NORMALISASI DATA MASTER + JAGA PRIMARY KEY SAAT UPSERT EXCEL  [3][7]
--    - NBM / NIS di-trim  (" 123 " dan "123" tidak lagi dianggap beda)
--    - Saat INSERT ... ON CONFLICT DO UPDATE, id baris lama dipertahankan
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.trg_normalize_master()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_TABLE_NAME = 'ustadz' THEN
        NEW.employee_number := btrim(NEW.employee_number);
        NEW.full_name       := btrim(NEW.full_name);
        NEW.email           := NULLIF(btrim(COALESCE(NEW.email, '')), '');
    ELSIF TG_TABLE_NAME = 'santri' THEN
        NEW.student_number  := btrim(NEW.student_number);
        NEW.full_name       := btrim(NEW.full_name);
    END IF;

    IF TG_OP = 'UPDATE' THEN
        NEW.id := OLD.id;   -- jangan pernah mengganti primary key
    END IF;
    RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS normalize_master_ins ON public.ustadz;
CREATE TRIGGER normalize_master_ins BEFORE INSERT ON public.ustadz
    FOR EACH ROW EXECUTE FUNCTION public.trg_normalize_master();
DROP TRIGGER IF EXISTS normalize_master_upd ON public.ustadz;
CREATE TRIGGER normalize_master_upd BEFORE UPDATE ON public.ustadz
    FOR EACH ROW EXECUTE FUNCTION public.trg_normalize_master();

DROP TRIGGER IF EXISTS normalize_master_ins ON public.santri;
CREATE TRIGGER normalize_master_ins BEFORE INSERT ON public.santri
    FOR EACH ROW EXECUTE FUNCTION public.trg_normalize_master();
DROP TRIGGER IF EXISTS normalize_master_upd ON public.santri;
CREATE TRIGGER normalize_master_upd BEFORE UPDATE ON public.santri
    FOR EACH ROW EXECUTE FUNCTION public.trg_normalize_master();

-- id absensi juga dipertahankan saat upsert (session_id, santri_id)
CREATE OR REPLACE FUNCTION public.trg_keep_id()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.id := OLD.id;
    RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS keep_id ON public.student_attendance;
CREATE TRIGGER keep_id BEFORE UPDATE ON public.student_attendance
    FOR EACH ROW EXECUTE FUNCTION public.trg_keep_id();

-- Rapikan data lama (hanya spasi di tepi; aman karena UNIQUE tetap terjaga)
UPDATE public.ustadz SET employee_number = btrim(employee_number)
 WHERE employee_number <> btrim(employee_number)
   AND NOT EXISTS (SELECT 1 FROM public.ustadz x
                    WHERE x.employee_number = btrim(public.ustadz.employee_number)
                      AND x.id <> public.ustadz.id);
UPDATE public.santri SET student_number = btrim(student_number)
 WHERE student_number <> btrim(student_number)
   AND NOT EXISTS (SELECT 1 FROM public.santri x
                    WHERE x.student_number = btrim(public.santri.student_number)
                      AND x.id <> public.santri.id);

-- ------------------------------------------------------------------------------
-- 8. TRIGGER: JADWAL PIKET — hitung week_start/day_name di server, bersihkan FK  [7]
--    week_start = hari Senin pada pekan tersebut (sama dengan aturan 1x/pekan di aplikasi)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.trg_piket_schedule_normalize()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    hari TEXT[] := ARRAY['Ahad','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];
BEGIN
    NEW.week_start := (date_trunc('week', NEW.schedule_date::timestamp))::date;
    NEW.day_name   := hari[EXTRACT(DOW FROM NEW.schedule_date)::int + 1];

    -- string kosong dari form tidak boleh masuk ke kolom FK
    IF NEW.substitute_ustadz_id IS NOT NULL AND btrim(NEW.substitute_ustadz_id) = '' THEN
        NEW.substitute_ustadz_id := NULL;
    END IF;
    IF NEW.session_type IS NULL OR btrim(NEW.session_type) = '' THEN
        NEW.session_type := 'both';
    END IF;
    RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS piket_schedule_normalize ON public.piket_schedule;
CREATE TRIGGER piket_schedule_normalize BEFORE INSERT OR UPDATE ON public.piket_schedule
    FOR EACH ROW EXECUTE FUNCTION public.trg_piket_schedule_normalize();

-- Perbaiki baris lama yang week_start / day_name-nya tidak konsisten
UPDATE public.piket_schedule SET schedule_date = schedule_date;

-- ------------------------------------------------------------------------------
-- 9. TRIGGER: updated_at OTOMATIS  [8]
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.trg_touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at := NOW();
    RETURN NEW;
END $$;

DO $$
DECLARE t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY['app_settings','profiles','ustadz','santri','piket_schedule',
                             'piket_realization','activity_sessions','student_attendance']
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS touch_updated_at ON public.%I', t);
        EXECUTE format('CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.%I
                        FOR EACH ROW EXECUTE FUNCTION public.trg_touch_updated_at()', t);
    END LOOP;
END $$;

-- ------------------------------------------------------------------------------
-- 10. PENGAMAN: JANGAN SAMPAI ADMIN AKTIF TERAKHIR TERHAPUS / DINONAKTIFKAN
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.trg_protect_last_admin()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF OLD.role = 'admin' AND OLD.is_active
       AND (TG_OP = 'DELETE' OR NEW.role <> 'admin' OR NEW.is_active IS NOT TRUE)
       AND NOT EXISTS (SELECT 1 FROM public.profiles
                        WHERE role = 'admin' AND is_active AND id <> OLD.id)
    THEN
        RAISE EXCEPTION 'Tidak dapat menghapus/menonaktifkan admin aktif terakhir.'
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

DROP TRIGGER IF EXISTS protect_last_admin ON public.profiles;
CREATE TRIGGER protect_last_admin BEFORE UPDATE OR DELETE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.trg_protect_last_admin();

-- ------------------------------------------------------------------------------
-- 11. RLS BERBASIS PERAN  [5][6]
--     admin            : baca + tulis semua
--     ustadz_piket     : baca semua; tulis sesi kegiatan, absensi, realisasi,
--                        ubah status jadwal piket
--     kepala_pengawas  : baca saja
--     anon (belum login): hanya boleh membaca app_settings (identitas lembaga)
-- ------------------------------------------------------------------------------

-- 11a. Hapus SEMUA policy lama (termasuk "Allow all ... USING (true)")
DO $$
DECLARE r RECORD;
BEGIN
    FOR r IN
        SELECT schemaname, tablename, policyname
          FROM pg_policies
         WHERE schemaname = 'public'
           AND tablename IN ('app_settings','profiles','ustadz','santri','piket_schedule',
                             'piket_realization','activity_sessions','student_attendance','audit_logs')
    LOOP
        EXECUTE format('DROP POLICY %I ON %I.%I', r.policyname, r.schemaname, r.tablename);
    END LOOP;
END $$;

ALTER TABLE public.app_settings       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ustadz             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.santri             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.piket_schedule     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.piket_realization  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_sessions  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs         ENABLE ROW LEVEL SECURITY;

-- 11b. Hak akses tingkat tabel
REVOKE ALL ON public.app_settings, public.profiles, public.ustadz, public.santri,
              public.piket_schedule, public.piket_realization, public.activity_sessions,
              public.student_attendance, public.audit_logs
    FROM anon;
GRANT SELECT ON public.app_settings TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON
      public.app_settings, public.profiles, public.ustadz, public.santri,
      public.piket_schedule, public.piket_realization, public.activity_sessions,
      public.student_attendance, public.audit_logs
    TO authenticated;
-- audit log bersifat append-only
REVOKE UPDATE, DELETE ON public.audit_logs FROM authenticated;

-- 11c. app_settings
CREATE POLICY app_settings_select ON public.app_settings
    FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY app_settings_admin_write ON public.app_settings
    FOR ALL TO authenticated USING (public.is_app_admin()) WITH CHECK (public.is_app_admin());

-- 11d. profiles
CREATE POLICY profiles_select ON public.profiles
    FOR SELECT TO authenticated
    USING (id = auth.uid() OR public.app_role() IN ('admin', 'kepala_pengawas'));
CREATE POLICY profiles_admin_write ON public.profiles
    FOR ALL TO authenticated USING (public.is_app_admin()) WITH CHECK (public.is_app_admin());

-- 11e. Data master: ustadz, santri
CREATE POLICY ustadz_select ON public.ustadz
    FOR SELECT TO authenticated USING (public.app_role() IS NOT NULL);
CREATE POLICY ustadz_admin_write ON public.ustadz
    FOR ALL TO authenticated USING (public.is_app_admin()) WITH CHECK (public.is_app_admin());

CREATE POLICY santri_select ON public.santri
    FOR SELECT TO authenticated USING (public.app_role() IS NOT NULL);
CREATE POLICY santri_admin_write ON public.santri
    FOR ALL TO authenticated USING (public.is_app_admin()) WITH CHECK (public.is_app_admin());

-- 11f. Jadwal & realisasi piket
CREATE POLICY piket_schedule_select ON public.piket_schedule
    FOR SELECT TO authenticated USING (public.app_role() IS NOT NULL);
CREATE POLICY piket_schedule_admin_write ON public.piket_schedule
    FOR ALL TO authenticated USING (public.is_app_admin()) WITH CHECK (public.is_app_admin());
CREATE POLICY piket_schedule_ustadz_update ON public.piket_schedule
    FOR UPDATE TO authenticated
    USING (public.app_role() = 'ustadz_piket') WITH CHECK (public.app_role() = 'ustadz_piket');

CREATE POLICY piket_realization_select ON public.piket_realization
    FOR SELECT TO authenticated USING (public.app_role() IS NOT NULL);
CREATE POLICY piket_realization_admin_write ON public.piket_realization
    FOR ALL TO authenticated USING (public.is_app_admin()) WITH CHECK (public.is_app_admin());
CREATE POLICY piket_realization_ustadz_insert ON public.piket_realization
    FOR INSERT TO authenticated WITH CHECK (public.app_role() = 'ustadz_piket');
CREATE POLICY piket_realization_ustadz_update ON public.piket_realization
    FOR UPDATE TO authenticated
    USING (public.app_role() = 'ustadz_piket') WITH CHECK (public.app_role() = 'ustadz_piket');

-- 11g. Sesi kegiatan & absensi santri
CREATE POLICY activity_sessions_select ON public.activity_sessions
    FOR SELECT TO authenticated USING (public.app_role() IS NOT NULL);
CREATE POLICY activity_sessions_admin_write ON public.activity_sessions
    FOR ALL TO authenticated USING (public.is_app_admin()) WITH CHECK (public.is_app_admin());
CREATE POLICY activity_sessions_ustadz_insert ON public.activity_sessions
    FOR INSERT TO authenticated WITH CHECK (public.app_role() = 'ustadz_piket');
CREATE POLICY activity_sessions_ustadz_update ON public.activity_sessions
    FOR UPDATE TO authenticated
    USING (public.app_role() = 'ustadz_piket') WITH CHECK (public.app_role() = 'ustadz_piket');

CREATE POLICY student_attendance_select ON public.student_attendance
    FOR SELECT TO authenticated USING (public.app_role() IS NOT NULL);
CREATE POLICY student_attendance_admin_write ON public.student_attendance
    FOR ALL TO authenticated USING (public.is_app_admin()) WITH CHECK (public.is_app_admin());
CREATE POLICY student_attendance_ustadz_insert ON public.student_attendance
    FOR INSERT TO authenticated WITH CHECK (public.app_role() = 'ustadz_piket');
CREATE POLICY student_attendance_ustadz_update ON public.student_attendance
    FOR UPDATE TO authenticated
    USING (public.app_role() = 'ustadz_piket') WITH CHECK (public.app_role() = 'ustadz_piket');

-- 11h. Audit log: semua pengguna aktif boleh mencatat & membaca (aplikasi memuatnya
--      untuk semua peran), tidak ada yang boleh mengubah/menghapus.
CREATE POLICY audit_logs_select ON public.audit_logs
    FOR SELECT TO authenticated USING (public.app_role() IS NOT NULL);
CREATE POLICY audit_logs_insert ON public.audit_logs
    FOR INSERT TO authenticated WITH CHECK (public.app_role() IS NOT NULL);

-- ------------------------------------------------------------------------------
-- 12. PASTIKAN SETTING DEFAULT ADA
-- ------------------------------------------------------------------------------
INSERT INTO public.app_settings (id) VALUES ('setting-default') ON CONFLICT (id) DO NOTHING;

COMMIT;

-- ==============================================================================
-- VERIFIKASI (jalankan manual setelah migration; hasil yang diharapkan di komentar)
-- ==============================================================================
-- (a) Admin punya profil aktif?  -> minimal 1 baris, role = 'admin', is_active = true
--     SELECT u.email, p.role, p.is_active
--       FROM auth.users u LEFT JOIN public.profiles p ON p.id = u.id;
--
-- (b) Kolom baru ada?            -> 4 + 1 + 1 baris
--     SELECT table_name, column_name FROM information_schema.columns
--      WHERE table_schema='public' AND column_name IN
--        ('document_city','document_date_mode','manual_document_date','recurring_template',
--         'session_type','activity_id');
--
-- (c) Policy aktif?              -> tidak ada policy bernama "Allow all ..."
--     SELECT tablename, policyname, cmd FROM pg_policies WHERE schemaname='public' ORDER BY 1,2;
--
-- (d) Tidak ada kolom pencatat NULL -> semua 0
--     SELECT count(*) FROM public.piket_schedule     WHERE created_by  IS NULL;
--     SELECT count(*) FROM public.student_attendance WHERE recorded_by IS NULL;
