// Sala Pro — riunisce tutti gli SQL in supabase/tutto.sql, nell'ordine giusto (da incollare una volta sola su Supabase).
//   node scripts/sql.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const FILES = ['supabase/core.sql', 'servizio/supabase/schema.sql', 'prenotazioni/supabase/schema.sql', 'cantina/supabase/schema.sql', 'briefing/supabase/schema.sql', 'bar/supabase/schema.sql', 'ospitalita/supabase/schema.sql', 'supabase/eventi.sql', 'supabase/giornata.sql', 'supabase/recap.sql', 'supabase/prestazioni.sql'];
const head = '-- ═══ SALA PRO — TUTTO IL DATABASE ═══\n-- FILE GENERATO da scripts/sql.mjs: incollalo intero in Supabase → SQL Editor → Run. Si può rilanciare.\n-- Contiene, in ordine: ' + FILES.join(', ') + '\n\n';
const out = head + FILES.map((f) => '-- ════════════ ' + f + ' ════════════\n' + readFileSync(join(ROOT, f), 'utf8').replace(/^-- ═══ Fine: se vedi questa riga hai copiato tutto ═══\s*$/m, '')).join('\n\n') + '\n-- ═══ Fine: se vedi questa riga hai copiato tutto ═══\n';
writeFileSync(join(ROOT, 'supabase/tutto.sql'), out);
console.log('scritto supabase/tutto.sql (' + FILES.length + ' file)');
