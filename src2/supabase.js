
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = "https://blnijoelcqwmhzghzlwr.supabase.co";

const SUPABASE_ANON_KEY = "BURAYA_SUPABASE_ANON_KEY_GELECEK";

export const supabase = createClient(
  SUPABASE_URL,
    SUPABASE_ANON_KEY
    );
    