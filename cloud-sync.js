
(() => {
  'use strict';

  const SUPABASE_URL = 'https://vpukneyudkffjdqbpfft.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_ZUpfS18bzv4m-G-_E_51lQ_fMKXIY8b';
  const STORAGE_KEY = 'rep_tracker_2_workouts_v1';

  let client = null;
  let userId = null;
  let syncing = false;
  let syncTimer = null;
  let knownCloudIds = new Set();

  function getLocalWorkouts() {
    try {
      const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  }

  function setStatus(message) {
    const el = document.getElementById('rep-cloud-status');
    if (el) el.textContent = message;
  }

  function addPanel() {
    if (document.getElementById('rep-cloud-panel')) return;

    const panel = document.createElement('section');
    panel.id = 'rep-cloud-panel';
    panel.style.cssText = `
      margin:14px;padding:16px;background:#0c120e;
      border:1px solid #1e2d23;border-radius:16px;
      color:#f0f7f3;font-family:Arial,sans-serif;
    `;

    panel.innerHTML = `
      <h3 style="color:#00ff88;margin-bottom:12px">REP TRACKER — ענן</h3>
      <div id="rep-cloud-login">
        <input id="rep-cloud-email" type="email" placeholder="כתובת אימייל"
          autocomplete="username"
          style="width:100%;padding:12px;margin-bottom:8px;border-radius:9px">
        <input id="rep-cloud-password" type="password" placeholder="סיסמה"
          autocomplete="current-password"
          style="width:100%;padding:12px;margin-bottom:8px;border-radius:9px">
        <button id="rep-cloud-login-btn"
          style="width:100%;padding:13px;background:#00ff88;border:0;border-radius:10px;font-weight:bold">
          התחברות
        </button>
      </div>
      <div id="rep-cloud-account" hidden>
        <p id="rep-cloud-user" style="margin-bottom:10px"></p>
        <button id="rep-cloud-sync-btn"
          style="padding:10px;background:#00ff88;border:0;border-radius:9px;font-weight:bold">
          סנכרן עכשיו
        </button>
        <button id="rep-cloud-logout-btn"
          style="padding:10px;margin-right:6px;background:#26352b;color:white;border:0;border-radius:9px">
          התנתקות
        </button>
      </div>
      <p id="rep-cloud-status" style="margin-top:12px;color:#8aa395;font-size:13px">
        מתחבר לשירות הענן...
      </p>
    `;

    const settings = document.getElementById('view-settings');
    if (settings) settings.prepend(panel);
    else document.body.prepend(panel);

    document.getElementById('rep-cloud-login-btn').onclick = login;
    document.getElementById('rep-cloud-sync-btn').onclick = syncNow;
    document.getElementById('rep-cloud-logout-btn').onclick = logout;
  }

  function showAccount(email) {
    document.getElementById('rep-cloud-login').hidden = true;
    document.getElementById('rep-cloud-account').hidden = false;
    document.getElementById('rep-cloud-user').textContent =
      'מחובר בתור: ' + email;
  }

  function showLogin() {
    document.getElementById('rep-cloud-login').hidden = false;
    document.getElementById('rep-cloud-account').hidden = true;
  }

  async function login() {
    const email = document.getElementById('rep-cloud-email').value.trim();
    const password = document.getElementById('rep-cloud-password').value;

    if (!email || !password) {
      setStatus('יש להזין אימייל וסיסמה.');
      return;
    }

    setStatus('מתחבר...');
    const { data, error } = await client.auth.signInWithPassword({
      email,
      password
    });

    if (error) {
      setStatus('שגיאה בהתחברות: ' + error.message);
      return;
    }

    userId = data.user.id;
    showAccount(data.user.email);
    await initialSync();
  }

  async function logout() {
    const { error } = await client.auth.signOut();
    if (error) {
      setStatus('שגיאה בהתנתקות: ' + error.message);
      return;
    }

    userId = null;
    knownCloudIds.clear();
    showLogin();
    setStatus('התנתקת מהחשבון. האימונים נשארו במכשיר.');
  }

  async function fetchCloud() {
    const { data, error } = await client
      .from('workouts')
      .select('app_workout_id, workout_data')
      .eq('user_id', userId);

    if (error) throw error;
    return data || [];
  }

  function workoutRow(workout) {
    return {
      user_id: userId,
      app_workout_id: workout.id,
      workout_date: new Date(
        (workout.date || new Date().toISOString().slice(0, 10)) + 'T12:00:00'
      ).toISOString(),
      workout_data: workout
    };
  }

  async function uploadWorkouts(workouts) {
    if (!workouts.length) return;

    const rows = workouts
      .filter(w => w && w.id)
      .map(workoutRow);

    if (!rows.length) return;

    const { error } = await client
      .from('workouts')
      .upsert(rows, { onConflict: 'user_id,app_workout_id' });

    if (error) throw error;
  }

  async function initialSync() {
    if (!userId || syncing) return;

    syncing = true;
    setStatus('בודק אימונים בענן...');

    try {
      const cloudRows = await fetchCloud();
      const local = getLocalWorkouts();

      const merged = new Map();

      local.forEach(w => {
        if (w && w.id) merged.set(w.id, w);
      });

      cloudRows.forEach(row => {
        if (row.workout_data && row.app_workout_id) {
          merged.set(row.app_workout_id, row.workout_data);
        }
      });

      const all = Array.from(merged.values()).sort(
        (a, b) => (a.date || '').localeCompare(b.date || '')
      );

      localStorage.setItem(STORAGE_KEY, JSON.stringify(all));

      await uploadWorkouts(all);

      knownCloudIds = new Set(all.map(w => w.id));
      setStatus('הסנכרון הושלם בהצלחה. האימונים שמורים בענן.');
      if (sessionStorage.getItem('rep-cloud-reloaded') !== '1') {
  sessionStorage.setItem('rep-cloud-reloaded', '1');
  location.reload();
} else {
  sessionStorage.removeItem('rep-cloud-reloaded');
}
    } catch (error) {
      setStatus('שגיאה בסנכרון: ' + error.message);
    } finally {
      syncing = false;
    }
  }

  async function syncNow() {
    if (!userId || syncing) return;

    syncing = true;
    setStatus('מסנכרן...');

    try {
      const local = getLocalWorkouts();
      const localIds = new Set(local.map(w => w.id));

      const deletedIds = [...knownCloudIds].filter(
        id => !localIds.has(id)
      );

      if (deletedIds.length) {
        const { error } = await client
          .from('workouts')
          .delete()
          .eq('user_id', userId)
          .in('app_workout_id', deletedIds);

        if (error) throw error;
      }

      await uploadWorkouts(local);

      knownCloudIds = localIds;
      setStatus('הכול מסונכרן בהצלחה.');
    } catch (error) {
      setStatus('הסנכרון נכשל. הנתונים המקומיים נשמרו. ' + error.message);
    } finally {
      syncing = false;
    }
  }

  function watchLocalChanges() {
    const originalSetItem = Storage.prototype.setItem;

    Storage.prototype.setItem = function(key, value) {
      originalSetItem.call(this, key, value);

      if (key === STORAGE_KEY && userId) {
        clearTimeout(syncTimer);
        syncTimer = setTimeout(syncNow, 1200);
      }
    };
  }

  async function start() {
    addPanel();

    try {
      const { data, error } = await client.auth.getSession();
      if (error) throw error;

      const session = data.session;

      if (session) {
        userId = session.user.id;
        showAccount(session.user.email);
        await initialSync();
      } else {
        showLogin();
        setStatus('הזן את פרטי החשבון שלך כדי להתחבר.');
      }
    } catch (error) {
      setStatus('לא ניתן להתחבר לענן: ' + error.message);
    }

    watchLocalChanges();
  }

  function loadSupabase() {
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';

    script.onload = () => {
      client = window.supabase.createClient(
        SUPABASE_URL,
        SUPABASE_KEY
      );
      start();
    };

    script.onerror = () => {
      addPanel();
      setStatus('לא ניתן לטעון את שירות הענן. בדוק חיבור לאינטרנט.');
    };

    document.head.appendChild(script);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadSupabase);
  } else {
    loadSupabase();
  }
})();
