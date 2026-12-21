/* Configuración de la web.
 * Sin supabaseUrl la web funciona en «modo local» (datos de docs/datos-local/, sin login): solo para probar.
 * Para publicarla, pon aquí la dirección del proyecto de Supabase y su clave pública («anon» / «publishable»).
 * La clave pública puede estar en la página: lo que protege los datos son las reglas de supabase/esquema.sql.
 */
window.SEMA_CONFIG = {
  supabaseUrl: 'https://dcunqnyzqcabboajgdil.supabase.co',
  supabaseAnonKey: 'sb_publishable_Gijp6CCA_kgrQ5LRkTdwAg_EWu-P4HY',
  bucket: 'panel'
};
